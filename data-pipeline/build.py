"""Bundled-data pipeline: fetch -> transform -> check -> write (data_sources.md section 7).

Usage (from data-pipeline/):
    python build.py fetch                                  # download raw files into raw/<today>[-n]/
    python build.py build [--recipe NAME] [--raw DIR]      # build one snapshot + manifest into ../app/public/data/
    python build.py all                                    # fetch, then build the default recipes
Recipes (mcdata/recipes.py): monthend (default lineage, current), long (long-history lineage),
shiller-average (iteration 1, kept so the old snapshots can be rebuilt).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from mcdata import checks, fetch, snapshot, transform
from mcdata.recipes import RECIPES, Recipe
from mcdata.sources import SOURCES

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw"
LICENSES = HERE / "licenses"
OUT = HERE.parent / "app" / "public" / "data"
LINEAGE_FILE = HERE / "lineage.json"  # snapshotId -> lineage (pipeline-side; not shipped)
DEFAULT_RECIPES = ["monthend", "long"]
WINDOW_HORIZONS = (10, 20, 30)


def latest_raw() -> Path:
    dirs = sorted(p for p in RAW.iterdir() if p.is_dir() and (p / "fetch_log.json").exists())
    if not dirs:
        sys.exit("no raw data: run `python build.py fetch` first")
    return dirs[-1]


def make_reader(raw_dir: Path):
    def read(key: str) -> str:
        path = raw_dir / SOURCES[key]["file"]
        if not path.exists():
            sys.exit(f"raw file {path.name} missing in {raw_dir.name}: fetch again")
        if path.suffix == ".zip":
            return fetch.read_zip_csv(path.read_bytes(), "F-F_Research_Data_Factors.csv")
        return path.read_text(encoding="utf-8")

    return read


def build(raw_dir: Path, recipe: Recipe, created: str | None) -> int:
    log = json.loads((raw_dir / "fetch_log.json").read_text())
    retrieved = log["retrieved"]
    for key, meta in log["files"].items():  # raw files must be what was fetched
        if hashlib.sha256((raw_dir / meta["file"]).read_bytes()).hexdigest() != meta["sha256"]:
            sys.exit(f"raw file {meta['file']} changed since fetch")
    print(f"recipe {recipe.name} (lineage {recipe.lineage}) from {raw_dir.name}")

    series = recipe.series(make_reader(raw_dir), retrieved[:7])
    for k, s in series.items():
        print(f"  {k}: {min(s)}..{max(s)} ({len(s)} months)")
    months, cols = transform.align(series, end=recipe.end)

    assets = [
        {
            "id": a.id,
            "label": a.label,
            "source": dict(a.source, retrieved=retrieved),
            "transform": a.transform,
            "licenseStatus": a.license_status,
            "caveats": a.caveats,
            "returns": cols[a.id],
        }
        for a in recipe.assets
    ]
    inflation = {"source": dict(recipe.inflation_source, retrieved=retrieved), "values": cols["inflation"]}
    snap = snapshot.build_snapshot(months, assets, inflation, created or retrieved)

    errors = checks.structural_checks(snap) + checks.spot_checks(snap, recipe.spot_checks)
    stats = checks.summary_stats(snap)
    for name, bounds in recipe.stat_bounds.items():
        for stat, (lo, hi) in bounds.items():
            if not lo <= stats[name][stat] <= hi:
                errors.append(f"{name} {stat} = {stats[name][stat]:.4f} outside [{lo}, {hi}]")

    print(f"period {months[0]}..{months[-1]} ({len(months)} months)")
    print("overlapping replay windows: " + ", ".join(
        f"{h}y: {transform.window_count(len(months), h)}" for h in WINDOW_HORIZONS))
    print(f"{'series':18} {'geo/yr':>8} {'arith/yr':>9} {'vol/yr':>8} {'min (month)':>20} {'max (month)':>20}")
    for name, s in stats.items():
        print(
            f"{name:18} {s['geo_annual']:8.2%} {s['arith_annual']:9.2%} {s['vol_annual']:8.2%} "
            f"{s['min']:9.2%} ({s['min_month']}) {s['max']:9.2%} ({s['max_month']})"
        )
    for r in recipe.spot_checks:
        try:
            v = checks.calendar_year_return(snap, r.series, int(r.month)) if len(r.month) == 4 else \
                checks._values(snap, r.series)[months.index(r.month)]
            print(f"  spot {r.series} {r.month}: {v:+.2%}  ({r.why})")
        except (KeyError, ValueError):
            pass
    if errors:
        print("CHECKS FAILED:\n  " + "\n  ".join(errors))
        return 1

    data, checksum = snapshot.serialize(snap)
    assert snapshot.verify_checksum(data)
    OUT.mkdir(parents=True, exist_ok=True)
    fname = f"snapshot-{snap['snapshotId']}.json"
    snapshot.write_immutable(OUT / fname, data)

    lineages = json.loads(LINEAGE_FILE.read_text()) if LINEAGE_FILE.exists() else {}
    lineages[snap["snapshotId"]] = recipe.lineage
    manifest_path = OUT / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else []
    same = {e["snapshotId"] for e in manifest if snapshot.lineage_of(lineages, e["snapshotId"]) == recipe.lineage}
    entry = {
        "snapshotId": snap["snapshotId"],
        "file": fname,
        "period": snap["period"],
        "assets": [{"id": a["id"], "label": a["label"]} for a in assets],
        "status": "current",
        "description": recipe.description.format(start=months[0], end=months[-1]),
    }
    manifest = snapshot.update_manifest(manifest, entry, supersede=same)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="ascii")
    LINEAGE_FILE.write_text(json.dumps(lineages, indent=2, sort_keys=True) + "\n", encoding="ascii")
    print(f"wrote {fname} ({len(data)} bytes, sha256 {checksum}) and manifest.json ({len(manifest)} entries)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["fetch", "build", "all"])
    ap.add_argument("--raw", type=Path, help="raw directory (default: latest in raw/)")
    ap.add_argument("--recipe", choices=sorted(RECIPES), action="append",
                    help=f"recipe to build (repeatable; default: {' '.join(DEFAULT_RECIPES)})")
    ap.add_argument("--accept-changed", action="store_true",
                    help="fetch: accept HTTPS files whose SHA-256 differs from the pin (review them first, then "
                    "update PINNED_SHA256 in mcdata/sources.py); plain-HTTP files must always match their pin")
    ap.add_argument("--date", help="snapshot creation date YYYY-MM-DD (default: retrieval date)")
    a = ap.parse_args()
    raw_dir = a.raw
    if a.command in ("fetch", "all"):
        raw_dir = fetch.fetch_all(RAW, LICENSES, accept_changed=a.accept_changed)
    if a.command in ("build", "all"):
        raw_dir = raw_dir or latest_raw()
        return max(build(raw_dir, RECIPES[name], a.date) for name in (a.recipe or DEFAULT_RECIPES))
    return 0


if __name__ == "__main__":
    sys.exit(main())

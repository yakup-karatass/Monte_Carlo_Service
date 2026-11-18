"""Sanity checks run on a snapshot before it is written (docs/data_sources.md section 7)."""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from typing import Dict, List, Optional

from .transform import next_month

RETURN_RANGE = (-0.60, 0.60)  # monthly total return
INFLATION_RANGE = (-0.08, 0.08)  # monthly CPI change; max since 1913 is +5.9% (July 1946, end of price controls)
LICENSE_STATUSES = {"development-only", "cleared"}  # contract: SnapshotAsset.licenseStatus


def structural_checks(snap: dict) -> List[str]:
    errs: List[str] = []
    months: List[str] = snap["months"]
    n = len(months)
    if n == 0:
        return ["no months"]
    if len(set(months)) != n:
        errs.append("duplicate months")
    for a, b in zip(months, months[1:]):
        if b != next_month(a) and b != a:
            errs.append(f"gap or unsorted months between {a} and {b}")
    if snap["period"] != {"start": months[0], "end": months[-1]}:
        errs.append(f"period {snap['period']} does not match months {months[0]}..{months[-1]}")
    if snap.get("frequency") != "monthly":
        errs.append("frequency must be 'monthly'")

    series = [(f"asset {a['id']}", a["returns"], RETURN_RANGE) for a in snap["assets"]]
    if "inflation" in snap:
        series.append(("inflation", snap["inflation"]["values"], INFLATION_RANGE))
    ids = [a["id"] for a in snap["assets"]]
    if len(set(ids)) != len(ids):
        errs.append("duplicate asset ids")
    for a in snap["assets"]:
        status = a.get("licenseStatus")
        if status is not None and status not in LICENSE_STATUSES:
            errs.append(f"asset {a['id']}: licenseStatus {status!r} not in {sorted(LICENSE_STATUSES)}")
        caveats = a.get("caveats")
        if caveats is not None and not (
            isinstance(caveats, list) and all(isinstance(c, str) and c.strip() for c in caveats)
        ):
            errs.append(f"asset {a['id']}: caveats must be a list of non-empty strings")
    for name, values, (lo, hi) in series:
        if len(values) != n:
            errs.append(f"{name}: length {len(values)} != {n} months")
            continue
        for m, v in zip(months, values):
            if not isinstance(v, (int, float)) or not math.isfinite(v):
                errs.append(f"{name}: non-finite value at {m}")
            elif not lo <= v <= hi:
                errs.append(f"{name}: {v} at {m} outside range [{lo}, {hi}]")
    return errs


@dataclass(frozen=True)
class SpotCheck:
    """`series` is an asset id or 'inflation'; `month` is YYYY-MM or a calendar year YYYY."""

    series: str
    month: str
    lo: Optional[float]
    hi: Optional[float]
    why: str


def _values(snap: dict, series: str) -> List[float]:
    if series == "inflation":
        return snap["inflation"]["values"]
    for a in snap["assets"]:
        if a["id"] == series:
            return a["returns"]
    raise KeyError(series)


def calendar_year_return(snap: dict, series: str, year: int) -> float:
    vals = _values(snap, series)
    sel = [v for m, v in zip(snap["months"], vals) if m.startswith(f"{year:04d}-")]
    if len(sel) != 12:
        raise KeyError(f"{year} incomplete")
    g = 1.0
    for v in sel:
        g *= 1.0 + v
    return g - 1.0


def spot_checks(snap: dict, rules: List[SpotCheck]) -> List[str]:
    errs: List[str] = []
    for r in rules:
        try:
            if len(r.month) == 4:
                v = calendar_year_return(snap, r.series, int(r.month))
            else:
                v = _values(snap, r.series)[snap["months"].index(r.month)]
        except (KeyError, ValueError):
            errs.append(f"{r.why}: {r.series} {r.month} not in snapshot")
            continue
        if (r.lo is not None and v < r.lo) or (r.hi is not None and v > r.hi):
            errs.append(f"{r.why}: {r.series} {r.month} = {v:.4f}, expected within [{r.lo}, {r.hi}]")
    return errs


def summary_stats(snap: dict) -> Dict[str, Dict[str, float]]:
    out: Dict[str, Dict[str, float]] = {}
    names = [a["id"] for a in snap["assets"]] + (["inflation"] if "inflation" in snap else [])
    for name in names:
        vals = _values(snap, name)
        g = 1.0
        for v in vals:
            g *= 1.0 + v
        i_min = min(range(len(vals)), key=vals.__getitem__)
        i_max = max(range(len(vals)), key=vals.__getitem__)
        out[name] = {
            "months": len(vals),
            "geo_annual": g ** (12.0 / len(vals)) - 1.0,
            "arith_annual": statistics.fmean(vals) * 12.0,
            "vol_annual": statistics.stdev(vals) * math.sqrt(12.0) if len(vals) > 1 else 0.0,
            "min": vals[i_min],
            "min_month": snap["months"][i_min],
            "max": vals[i_max],
            "max_month": snap["months"][i_max],
        }
    return out

import json
import math
from pathlib import Path

import pytest

from mcdata import presets as pr
from mcdata import snapshot as sn

DATA = Path(__file__).resolve().parents[2] / "app" / "public" / "data"
LONG_ID = "2026-11-17-221ae6"
LEVELS = ("cautious", "middle", "hopeful")


def _synthetic_snapshot(n_months=300):
    """Three assets with known, deterministic monthly returns (no randomness)."""
    months = [f"{1950 + i // 12}-{i % 12 + 1:02d}" for i in range(n_months)]
    eq = [0.01 + 0.04 * math.sin(i * 0.7) for i in range(n_months)]
    bd = [0.004 + 0.01 * math.sin(i * 0.3 + 1) for i in range(n_months)]
    cash = [0.002 + 0.001 * (i / n_months) for i in range(n_months)]
    infl = [0.002 + 0.002 * math.sin(i * 0.11) for i in range(n_months)]
    src = {"name": "S", "url": "", "retrieved": "2026-11-17", "license": "L"}
    assets = [
        {"id": "us_equity", "label": "E", "source": src, "transform": "t", "returns": eq},
        {"id": "us_treasury_10y", "label": "B", "source": src, "transform": "t", "returns": bd},
        {"id": "us_tbill_3m", "label": "C", "source": src, "transform": "t", "returns": cash},
    ]
    return sn.build_snapshot(months, assets, {"source": src, "values": infl}, "2026-11-17")


def _long_snapshot():
    return json.loads((DATA / f"snapshot-{LONG_ID}.json").read_text())


# ---------- the math ----------

def test_arithmetic_from_geometric_round_trips_through_the_engine_conversion():
    # Engine (app/src/sim/convert.ts): sigma2 = ln(1 + s^2/(1+a)^2), m = ln(1+a) - sigma2/2.
    for g, s in [(0.08, 0.2), (0.03, 0.06), (0.01, 0.005), (-0.02, 0.3)]:
        a = pr.arithmetic_from_geometric(g, s)
        sigma2 = math.log1p(s * s / (1 + a) ** 2)
        assert math.exp(math.log1p(a) - sigma2 / 2) - 1 == pytest.approx(g, abs=1e-12)
        assert a >= g


def test_rolling_geometric_returns_counts_windows_and_matches_a_direct_calculation():
    r = [0.01, -0.02, 0.03, 0.0, 0.015]
    g = pr.rolling_annualized(r, window=3)
    assert len(g) == 3
    assert g[0] == pytest.approx(((1.01 * 0.98 * 1.03) ** (12 / 3)) - 1)


def test_percentiles_use_linear_interpolation():
    assert pr.percentiles([1.0, 2.0, 3.0, 4.0, 5.0], (0.25, 0.5, 0.75)) == (2.0, 3.0, 4.0)
    assert pr.percentiles([float(i) for i in range(11)], (0.1, 0.5, 0.9)) == pytest.approx((1.0, 5.0, 9.0))
    assert pr.LEVEL_PERCENTILES == (0.10, 0.50, 0.90)


def test_real_returns_remove_inflation_month_by_month():
    assert pr.real_returns([0.03, -0.01], [0.01, 0.02]) == pytest.approx([1.03 / 1.01 - 1, 0.99 / 1.02 - 1])


def test_snapshot_without_inflation_is_refused():
    snap = _synthetic_snapshot()
    del snap["inflation"]
    with pytest.raises(ValueError, match="inflation"):
        pr.derive_presets(snap)


# ---------- the derived preset set ----------

def test_derive_presets_shape_matches_contract():
    p = pr.derive_presets(_synthetic_snapshot())
    assert list(p) == ["schemaVersion", "snapshotId", "method", "disclosure", "basis", "assets", "correlation", "checksumSha256"]
    assert p["schemaVersion"] == 1
    assert p["basis"] == "real"
    assert "inflation-adjusted" in p["method"] and "today's money" in p["disclosure"]
    assert [a["kind"] for a in p["assets"]] == ["stocks", "bonds", "cash"]
    assert [a["sourceAssetId"] for a in p["assets"]] == ["us_equity", "us_treasury_10y", "us_tbill_3m"]
    for a in p["assets"]:
        assert list(a) == ["kind", "sourceAssetId", "label", "levels"]
        assert list(a["levels"]) == list(LEVELS)
        for lv in a["levels"].values():
            assert list(lv) == ["expectedAnnualReturn", "annualVolatility", "explanation"]
            assert lv["explanation"].strip()
    assert "US" in p["disclosure"] and "other" in p["disclosure"].lower()


def test_derive_presets_is_reproducible_byte_for_byte():
    a, _ = sn.serialize(pr.derive_presets(_synthetic_snapshot()))
    b, _ = sn.serialize(pr.derive_presets(_synthetic_snapshot()))
    assert a == b
    assert sn.verify_checksum(a)


def test_levels_are_ordered_and_volatility_is_shared():
    p = pr.derive_presets(_synthetic_snapshot())
    for a in p["assets"]:
        lv = a["levels"]
        assert lv["cautious"]["expectedAnnualReturn"] <= lv["middle"]["expectedAnnualReturn"] <= lv["hopeful"]["expectedAnnualReturn"]
        assert lv["cautious"]["annualVolatility"] == lv["middle"]["annualVolatility"] == lv["hopeful"]["annualVolatility"]


def test_correlation_is_a_valid_correlation_matrix():
    c = pr.derive_presets(_synthetic_snapshot())["correlation"]
    assert len(c) == 3 and all(len(row) == 3 for row in c)
    for i in range(3):
        assert c[i][i] == 1
        for j in range(3):
            assert c[i][j] == c[j][i] and -1 <= c[i][j] <= 1
    assert pr.is_positive_semidefinite(c)


def test_missing_asset_is_refused():
    snap = _synthetic_snapshot()
    snap["assets"] = snap["assets"][:2]
    with pytest.raises(ValueError, match="us_tbill_3m"):
        pr.derive_presets(snap)


def test_too_short_history_is_refused():
    with pytest.raises(ValueError, match="20-year"):
        pr.derive_presets(_synthetic_snapshot(n_months=200))


# ---------- the bundled long-history snapshot (D8) ----------

@pytest.fixture(scope="module")
def long_presets():
    return pr.derive_presets(_long_snapshot())


def test_long_history_presets_are_plausible(long_presets):
    p = {a["kind"]: a["levels"] for a in long_presets["assets"]}
    assert long_presets["snapshotId"] == LONG_ID
    # Plausible ranges for US history 1926-2025 (REAL, arithmetic annual; 10th/50th/90th percentile).
    assert 0.0 <= p["stocks"]["cautious"]["expectedAnnualReturn"] <= 0.08
    assert 0.05 <= p["stocks"]["middle"]["expectedAnnualReturn"] <= 0.11
    assert 0.08 <= p["stocks"]["hopeful"]["expectedAnnualReturn"] <= 0.16
    for lv in LEVELS:
        assert -0.05 <= p["bonds"][lv]["expectedAnnualReturn"] <= 0.09
        assert -0.06 <= p["cash"][lv]["expectedAnnualReturn"] <= 0.05
    # Real cash lost money in the weakest 20-year periods (1940s inflation).
    assert p["cash"]["cautious"]["expectedAnnualReturn"] < 0
    assert 0.14 <= p["stocks"]["middle"]["annualVolatility"] <= 0.25
    assert 0.03 <= p["bonds"]["middle"]["annualVolatility"] <= 0.10
    assert 0.0 < p["cash"]["middle"]["annualVolatility"] <= 0.03
    # Riskier assets earn more in the typical case.
    assert p["stocks"]["middle"]["expectedAnnualReturn"] > p["bonds"]["middle"]["expectedAnnualReturn"] > p["cash"]["middle"]["expectedAnnualReturn"]
    assert p["stocks"]["middle"]["annualVolatility"] > p["bonds"]["middle"]["annualVolatility"] > p["cash"]["middle"]["annualVolatility"]
    assert pr.is_positive_semidefinite(long_presets["correlation"])


def test_bundled_presets_file_is_what_the_pipeline_derives(long_presets):
    expected, _ = sn.serialize(long_presets)
    assert (DATA / f"presets-{LONG_ID}.json").read_bytes() == expected


def test_manifest_marks_long_history_as_default_and_links_its_presets():
    manifest = json.loads((DATA / "manifest.json").read_text())
    defaults = [e for e in manifest if e.get("isDefault")]
    assert [e["snapshotId"] for e in defaults] == [LONG_ID]
    assert defaults[0]["status"] == "current"
    assert defaults[0]["presetsFile"] == f"presets-{LONG_ID}.json"
    assert {e["snapshotId"] for e in manifest if e["status"] == "current"} == {LONG_ID, "2026-11-17-1df7c2"}


# ---------- manifest helpers ----------

def test_mark_default_sets_exactly_one_flag_on_the_current_entry_of_the_lineage():
    manifest = [
        {"snapshotId": "a", "status": "superseded", "isDefault": True},
        {"snapshotId": "b", "status": "current"},
        {"snapshotId": "c", "status": "current"},
    ]
    out = pr.mark_default(manifest, {"a": "long-history", "b": "default", "c": "long-history"}, "long-history")
    assert [e.get("isDefault", False) for e in out] == [False, False, True]
    assert "isDefault" not in out[0]


def test_mark_default_writes_a_stable_key_order():
    e = {"snapshotId": "c", "status": "current", "presetsFile": "presets-c.json"}
    out = pr.mark_default([e], {"c": "long-history"}, "long-history")
    assert list(out[0])[-2:] == ["isDefault", "presetsFile"]


def test_link_presets_only_on_the_matching_entry():
    manifest = [{"snapshotId": "a"}, {"snapshotId": "b", "presetsFile": "presets-b.json"}]
    out = pr.link_presets(manifest, "a")
    assert out[0]["presetsFile"] == "presets-a.json"
    assert out[1]["presetsFile"] == "presets-b.json"

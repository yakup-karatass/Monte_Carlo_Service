"""Beginner presets (iteration 3, decision D8): cautious / middle / hopeful assumptions for
stocks, bonds and cash, derived from one bundled snapshot. Output matches the contract
`PresetSet` (app/src/contracts/types.ts) and is written to app/public/data/presets-<snapshotId>.json
with the same checksum rule as snapshots (mcdata/snapshot.py).

Method (docs/data_sources.md section 4; owner decision 2026-11-18: REAL returns, 10th/50th/90th percentile):
0. Monthly returns are made real with the snapshot's own CPI series: (1 + r) / (1 + inflation) - 1.
1. For each asset, take every overlapping 20-year (240-month) window of real monthly returns and its
   compound ("geometric") annual growth g = exp(12 * mean(ln(1 + r))) - 1.
2. cautious / middle / hopeful = 10th / 50th / 90th percentile of g (linear interpolation).
3. Volatility: one value per asset from the whole period (real log-return variance, annualised),
   shared by the three levels, so the levels differ only in growth.
4. g is converted to the expected ARITHMETIC annual return a that the engine expects
   (app/src/sim/convert.ts arithmeticToMonthlyLog), so a lognormal run with (a, s) reproduces g.
5. Correlation of real monthly log returns over the whole period (as estimateLogParams in the app).
Deterministic: no randomness, standard library only.
"""

from __future__ import annotations

import math
from typing import Dict, List, Sequence, Tuple

WINDOW_MONTHS = 240
LEVELS = ("cautious", "middle", "hopeful")
LEVEL_PERCENTILES = (0.10, 0.50, 0.90)
DIGITS = 4

# kind, snapshot asset id, user-facing label (order = correlation order).
ASSETS: Tuple[Tuple[str, str, str], ...] = (
    ("stocks", "us_equity", "Stocks (US total stock market)"),
    ("bonds", "us_treasury_10y", "Bonds (US 10-year Treasury)"),
    ("cash", "us_tbill_3m", "Cash (US Treasury bills)"),
)

DISCLOSURE = (
    "Inflation-adjusted, in today's money. Based on US history only (1926 to 2025), one of the strongest "
    "markets of the last century; other markets and the future can be very different. These are not forecasts."
)

_LEVEL_TEXT = {
    "cautious": "a weak 20-year stretch: 9 in 10 such periods did better",
    "middle": "a typical 20-year stretch: half of such periods did better, half did worse",
    "hopeful": "a strong 20-year stretch: only 1 in 10 such periods did better",
}

_ASSET_NOTE = {
    "stocks": "Stocks can still fall a lot in single years, whichever level you pick.",
    "bonds": "Bond ups and downs before 1962 come from a smoothed proxy, so bond risk may be understated.",
    "cash": "Cash barely moves in value, but in some periods it did not keep up with inflation.",
}


def arithmetic_from_geometric(g: float, s: float) -> float:
    """Expected arithmetic annual return `a` such that, with annual volatility `s`, the engine's
    lognormal conversion has compound growth `g`: (1+a) / sqrt(1 + s^2/(1+a)^2) = 1+g,
    i.e. A^2 = (G^2 + sqrt(G^4 + 4 G^2 s^2)) / 2 with A = 1+a, G = 1+g."""
    G2 = (1.0 + g) ** 2
    A2 = (G2 + math.sqrt(G2 * G2 + 4.0 * G2 * s * s)) / 2.0
    return math.sqrt(A2) - 1.0


def rolling_annualized(returns: Sequence[float], window: int = WINDOW_MONTHS) -> List[float]:
    """Compound annual growth of every overlapping `window`-month period."""
    logs = [math.log1p(r) for r in returns]
    if len(logs) < window:
        return []
    out = []
    s = sum(logs[:window])
    out.append(math.expm1(12.0 * s / window))
    for i in range(window, len(logs)):
        s += logs[i] - logs[i - window]
        out.append(math.expm1(12.0 * s / window))
    return out


def real_returns(returns: Sequence[float], inflation: Sequence[float]) -> List[float]:
    """Inflation-adjusted monthly returns: (1 + r) / (1 + i) - 1."""
    return [(1.0 + r) / (1.0 + i) - 1.0 for r, i in zip(returns, inflation)]


def percentiles(values: Sequence[float], ps: Sequence[float]) -> Tuple[float, ...]:
    """Percentiles with linear interpolation (numpy default, statistics 'inclusive')."""
    v = sorted(values)
    n = len(v)

    def q(p: float) -> float:
        h = (n - 1) * p
        lo = math.floor(h)
        hi = min(lo + 1, n - 1)
        return v[lo] + (h - lo) * (v[hi] - v[lo])

    return tuple(q(p) for p in ps)


def _mean(x: Sequence[float]) -> float:
    return sum(x) / len(x)


def _cov(x: Sequence[float], y: Sequence[float]) -> float:
    mx, my = _mean(x), _mean(y)
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / (len(x) - 1)


def is_positive_semidefinite(m: Sequence[Sequence[float]], tol: float = 1e-9) -> bool:
    """Cholesky with a small tolerance (a valid correlation matrix must pass)."""
    n = len(m)
    L = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1):
            s = m[i][j] - sum(L[i][k] * L[j][k] for k in range(j))
            if i == j:
                if s < -tol:
                    return False
                L[i][i] = math.sqrt(max(s, 0.0))
            else:
                L[i][j] = s / L[j][j] if L[j][j] > tol else 0.0
    return True


def _pct(x: float) -> str:
    return f"{x * 100:.1f}%"


def derive_presets(snap: dict) -> dict:
    by_id = {a["id"]: a for a in snap["assets"]}
    for _, asset_id, _ in ASSETS:
        if asset_id not in by_id:
            raise ValueError(f"snapshot {snap['snapshotId']} has no asset {asset_id}")
    if not snap.get("inflation"):
        raise ValueError(f"snapshot {snap['snapshotId']} has no inflation series (real presets need one)")
    infl = snap["inflation"]["values"]
    real = {aid: real_returns(by_id[aid]["returns"], infl) for _, aid, _ in ASSETS}
    n = len(snap["months"])
    if n < WINDOW_MONTHS + 12:
        raise ValueError(f"snapshot {snap['snapshotId']} is too short for 20-year windows ({n} months)")
    windows = n - WINDOW_MONTHS + 1
    start, end = snap["period"]["start"], snap["period"]["end"]

    logs = [[math.log1p(r) for r in real[aid]] for _, aid, _ in ASSETS]
    assets = []
    for (kind, asset_id, label), lg in zip(ASSETS, logs):
        sigma2 = 12.0 * _cov(lg, lg)
        g = dict(zip(LEVELS, percentiles(rolling_annualized(real[asset_id]), LEVEL_PERCENTILES)))
        # Arithmetic volatility at the typical level; shared by all three levels.
        a_mid = math.expm1(math.log1p(g["middle"]) + sigma2 / 2.0)
        s = round((1.0 + a_mid) * math.sqrt(math.expm1(sigma2)), DIGITS)
        levels: Dict[str, dict] = {}
        for lv in LEVELS:
            a = round(arithmetic_from_geometric(g[lv], s), DIGITS)
            levels[lv] = {
                "expectedAnnualReturn": a,
                "annualVolatility": s,
                "explanation": (
                    f"{lv.capitalize()}: like {_LEVEL_TEXT[lv]}. In US history this meant growing about "
                    f"{_pct(g[lv])} a year over 20 years after inflation (in today's money), before fees. {_ASSET_NOTE[kind]}"
                ),
            }
        assets.append({"kind": kind, "sourceAssetId": asset_id, "label": label, "levels": levels})

    vols = [math.sqrt(_cov(x, x)) for x in logs]
    k = len(logs)
    corr = [[1.0 if i == j else round(_cov(logs[i], logs[j]) / (vols[i] * vols[j]), DIGITS) for j in range(k)] for i in range(k)]
    if not is_positive_semidefinite(corr):
        raise ValueError("derived correlation matrix is not positive semidefinite")

    method = (
        f"Every 20-year period of inflation-adjusted US monthly returns from {start} to {end} ({windows} overlapping "
        "periods) was ranked by its yearly compound growth, separately for stocks, bonds and cash. Cautious is the "
        "period one tenth of the way up the ranking (10th percentile), middle is the median, hopeful is nine tenths "
        "up (90th percentile). Ups and downs (volatility) and how the assets move together (correlation) come from "
        "the whole period and are the same for all three levels. Returns are inflation-adjusted (in today's money) "
        "and before fees, and are stated as the average yearly return the simulator expects, so a run reproduces "
        "each level's compound growth."
    )
    return {
        "schemaVersion": 1,
        "snapshotId": snap["snapshotId"],
        "method": method,
        "disclosure": DISCLOSURE,
        "basis": "real",
        "assets": assets,
        "correlation": corr,
        "checksumSha256": "0" * 64,
    }


def presets_file_name(snapshot_id: str) -> str:
    return f"presets-{snapshot_id}.json"


def mark_default(manifest: List[dict], lineages: dict, default_lineage: str) -> List[dict]:
    """Exactly one `isDefault: true`: the current entry of `default_lineage` (the last one if several)."""
    from .snapshot import lineage_of

    out = [{k: v for k, v in e.items() if k != "isDefault"} for e in manifest]
    current = [e for e in out if e.get("status") == "current" and lineage_of(lineages, e["snapshotId"]) == default_lineage]
    if current:
        current[-1]["isDefault"] = True
    # Stable key order (isDefault before presetsFile) so rebuilds write identical manifests.
    for e in out:
        if "presetsFile" in e:
            e["presetsFile"] = e.pop("presetsFile")
    return out


def link_presets(manifest: List[dict], snapshot_id: str) -> List[dict]:
    return [dict(e, presetsFile=presets_file_name(snapshot_id)) if e["snapshotId"] == snapshot_id else dict(e) for e in manifest]

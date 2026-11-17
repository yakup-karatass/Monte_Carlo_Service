"""V11: the Rust engine (via engine-cli) and the NumPy reference agree within 4 standard errors
(lognormal, Student-t, bootstrap), or exactly (historical replay, which has no randomness).

The two use different random generators, so the comparison is statistical:
- means: |diff| <= 4 * sqrt(se_rust^2 + se_ref^2)
- probabilities: |diff| <= 4 * sqrt(p(1-p) * (1/n_rust_eff + 1/n_ref))
- quantiles (distribution-free): the share of reference paths below the Rust quantile is
  compared with q, SE sqrt(q(1-q) * (1/n_rust_eff + 1/n_ref)).
Antithetic Rust runs use n_rust_eff = N/2, which is conservative for probabilities and quantiles.

With VALIDATION_OUT set, each case writes case-<id>.json for the validation report
(scripts/build-report.mjs).
"""

import copy
import json
import math
import os
import subprocess
from pathlib import Path

import numpy as np
import pytest

from mc_reference import replay, simulate_bootstrap, simulate_lognormal, simulate_student_t

ROOT = Path(__file__).resolve().parent.parent
ENGINE_DIR = ROOT / "engine"
CLI = ENGINE_DIR / "target" / "release" / ("engine-cli.exe" if os.name == "nt" else "engine-cli")
TOL = 4.0
REF_PATHS = 200_000

GOAL_SPEC = {
    "specVersion": "1",
    "assets": ["equity", "bonds"],
    "lognormal": {
        "logMean": [0.0055, 0.0022],
        "logVol": [0.045, 0.015],
        "correlation": [[1.0, 0.25], [0.25, 1.0]],
        "antithetic": True,
    },
    "historical": None,
    "realReturns": True,
    "inflationMonthly": 0.0017,
    "portfolios": [{"id": "balanced", "weights": [0.6, 0.4]}],
    "horizonYears": 20,
    "initialAmount": 20000.0,
    "monthlyContribution": 300.0,
    "contributionGrowth": 0.02,
    "annualFee": 0.004,
    "rebalancing": "yearly",
    "goalAmount": 150000.0,
    "pathCount": 100000,
    "batchSize": 1000,
    "seed": "987654321",
}


def compare_spec():
    spec = copy.deepcopy(GOAL_SPEC)
    spec["portfolios"] = [
        {"id": "cautious", "weights": [0.3, 0.7]},
        {"id": "growth", "weights": [0.9, 0.1]},
        {"id": "all-equity", "weights": [1.0, 0.0]},
    ]
    spec["rebalancing"] = "monthly"
    spec["goalAmount"] = None
    return spec


def withdrawal_spec():
    spec = copy.deepcopy(GOAL_SPEC)
    spec["initialAmount"] = 300000.0
    spec["monthlyContribution"] = -1800.0
    spec["contributionGrowth"] = 0.0
    spec["rebalancing"] = "none"
    spec["horizonYears"] = 30
    spec["goalAmount"] = 1.0
    return spec


def with_student_t(spec, nu=5.0):
    spec = copy.deepcopy(spec)
    spec["studentT"] = {**spec["lognormal"], "degreesOfFreedom": nu}
    spec["lognormal"] = None
    return spec


def with_history(spec, months=300):
    """A synthetic two-asset history (fixed NumPy seed) for the bootstrap and replay."""
    spec = copy.deepcopy(spec)
    rng = np.random.default_rng(77)
    equity = 0.006 + 0.045 * rng.standard_t(5, months) * math.sqrt(3 / 5)
    bonds = 0.002 + 0.012 * rng.standard_normal(months)
    spec["historical"] = {
        "returns": [[round(float(a), 6), round(float(b), 6)] for a, b in zip(equity, bonds)],
        "inflation": [round(float(x), 6) for x in 0.002 + 0.001 * rng.standard_normal(months)],
        "blockLength": None,
    }
    spec["lognormal"] = None
    return spec


@pytest.fixture(scope="session")
def cli():
    subprocess.run(
        ["cargo", "build", "--release", "--quiet", "--bin", "engine-cli"],
        cwd=ENGINE_DIR,
        check=True,
    )
    assert CLI.exists(), CLI
    return CLI


def run_engine(cli_path, spec, tmp_path):
    spec_file = tmp_path / "spec.json"
    spec_file.write_text(json.dumps(spec))
    out = subprocess.run([str(cli_path), str(spec_file)], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def record(case_id, name, passed, tolerance, expected, measured, details=None):
    """Writes the case for the validation report, then fails the test if it did not pass."""
    out = os.environ.get("VALIDATION_OUT")
    if out:
        case = {"id": case_id, "name": name, "category": "cross-implementation", "status": "pass" if passed else "fail",
                "tolerance": tolerance, "expected": expected, "measured": measured}
        if details:
            case["details"] = details
        Path(out, f"case-{case_id}.json").write_text(json.dumps(case, indent=2, ensure_ascii=False), encoding="utf-8")
    assert passed, f"{case_id} {name}: {measured} ({tolerance})"


def z_score(a, b, se):
    return (a - b) / se if se > 0 else (0.0 if a == b else math.inf)


def portfolio_z_scores(summary, spec, ref):
    """z-scores of every compared statistic of one portfolio (Rust summary vs reference paths)."""
    n_rust = summary["paths"] / (2 if summary["antithetic"] else 1)
    n_ref = ref["paths"]
    assert summary["totalContributed"] == pytest.approx(ref["total_contributed"], rel=1e-12)
    zs = {
        "terminal mean": z_score(
            summary["terminalMean"],
            ref["terminal"].mean(),
            math.hypot(summary["terminalMeanSe"], ref["terminal"].std(ddof=1) / math.sqrt(n_ref)),
        )
    }
    probabilities = [("lossProbability", ref["terminal"] < ref["total_contributed"]), ("ruinProbability", ref["ruined"])]
    if spec["goalAmount"] is not None:
        probabilities.append(("goalProbability", ref["terminal"] >= spec["goalAmount"]))
    for key, events in probabilities:
        p_ref = events.mean()
        p = max(min(0.5 * (p_ref + summary[key]), 1 - 1e-12), 1e-12)
        se = math.sqrt(p * (1 - p) * (1 / n_rust + 1 / n_ref))
        se = max(se, 1 / n_ref)  # both near 0 or 1: allow a single-path difference
        zs[key] = z_score(summary[key], p_ref, se)
    for key, q in [("p5", 0.05), ("p25", 0.25), ("p50", 0.5), ("p75", 0.75), ("p95", 0.95)]:
        # With point masses (ruined paths at 0) q only has to lie in [P(X < x), P(X <= x)].
        x = summary["quantiles"][key]
        below, at_or_below = (ref["terminal"] < x).mean(), (ref["terminal"] <= x).mean()
        nearest = min(max(q, below), at_or_below)
        zs[f"quantile {key}"] = z_score(nearest, q, math.sqrt(q * (1 - q) * (1 / n_rust + 1 / n_ref)))
    return zs


def check_model(case_id, name, cli, tmp_path, spec, model, simulate):
    result = run_engine(cli, spec, tmp_path)
    summaries = [s for s in result["summaries"] if s["model"] == model]
    assert len(summaries) == len(spec["portfolios"])
    worst_name, worst = "", 0.0
    for i, summary in enumerate(summaries):
        ref = simulate(spec, i, result["info"], 2024 + i)
        for stat, z in portfolio_z_scores(summary, spec, ref).items():
            if abs(z) >= abs(worst):
                worst_name, worst = f"{summary['portfolio']}: {stat}", z
    record(
        case_id,
        name,
        abs(worst) <= TOL,
        "every statistic within 4 SE",
        "Rust engine = NumPy reference (independent generator and code)",
        f"largest |z| = {abs(worst):.2f} ({worst_name})",
        f"{len(summaries)} portfolio(s); Rust {summaries[0]['paths']} paths, reference {REF_PATHS}",
    )


def lognormal_ref(spec, i, _info, seed):
    return simulate_lognormal(spec, i, REF_PATHS, seed)


def student_t_ref(spec, i, _info, seed):
    return simulate_student_t(spec, i, REF_PATHS, seed)


def bootstrap_ref(spec, i, info, seed):
    return simulate_bootstrap(spec, i, REF_PATHS, seed, info["blockLength"])


@pytest.mark.parametrize(
    "case_id,name,spec_factory",
    [
        ("V11", "Rust vs NumPy, lognormal: goal template", lambda: copy.deepcopy(GOAL_SPEC)),
        ("V11b", "Rust vs NumPy, lognormal: compare template (3 portfolios)", compare_spec),
        ("V11c", "Rust vs NumPy, lognormal: withdrawal plan (ruin)", withdrawal_spec),
    ],
)
def test_lognormal_matches_numpy_reference(cli, tmp_path, case_id, name, spec_factory):
    check_model(case_id, name, cli, tmp_path, spec_factory(), "lognormal", lognormal_ref)


@pytest.mark.parametrize(
    "case_id,name,spec_factory",
    [
        ("V11d", "Rust vs NumPy, Student-t (ν = 5): goal template", lambda: with_student_t(GOAL_SPEC)),
        ("V11e", "Rust vs NumPy, Student-t (ν = 5): compare template", lambda: with_student_t(compare_spec())),
        ("V11f", "Rust vs NumPy, Student-t (ν = 5): withdrawal plan", lambda: with_student_t(withdrawal_spec())),
    ],
)
def test_student_t_matches_numpy_reference(cli, tmp_path, case_id, name, spec_factory):
    check_model(case_id, name, cli, tmp_path, spec_factory(), "studentT", student_t_ref)


@pytest.mark.parametrize(
    "case_id,name,spec_factory",
    [
        ("V11g", "Rust vs NumPy, stationary bootstrap: goal template", lambda: with_history(GOAL_SPEC)),
        ("V11h", "Rust vs NumPy, stationary bootstrap: compare template", lambda: with_history(compare_spec())),
    ],
)
def test_bootstrap_matches_numpy_reference(cli, tmp_path, case_id, name, spec_factory):
    check_model(case_id, name, cli, tmp_path, spec_factory(), "bootstrap", bootstrap_ref)


def test_replay_matches_numpy_reference_exactly(cli, tmp_path):
    spec = with_history(compare_spec())
    result = run_engine(cli, spec, tmp_path)
    summaries = [s for s in result["summaries"] if s["model"] == "replay"]
    windows = 300 - 12 * spec["horizonYears"] + 1
    assert len(summaries) == len(spec["portfolios"])
    worst = 0.0
    for i, summary in enumerate(summaries):
        ref = replay(spec, i)
        assert summary["paths"] == ref["paths"] == windows
        assert summary["stressTest"] is True
        terminal = np.sort(ref["terminal"])
        pairs = [(summary["terminalMean"], terminal.mean())]
        pairs += [
            (summary["quantiles"][k], np.quantile(terminal, q))
            for k, q in [("p5", 0.05), ("p25", 0.25), ("p50", 0.5), ("p75", 0.75), ("p95", 0.95)]
        ]
        worst = max([worst] + [abs(a - b) / abs(b) for a, b in pairs])
        assert summary["lossProbability"] == (ref["terminal"] < ref["total_contributed"]).mean()
    record(
        "V11i",
        "Rust vs NumPy, historical replay (deterministic): every window",
        worst < 1e-9,
        "relative difference < 1e-9",
        f"{windows} windows × {len(summaries)} portfolios, identical statistics",
        f"largest relative difference {worst:.1e}",
    )


def test_reference_reproduces_closed_form_mean():
    """The reference itself is checked against V2's closed form before it judges the engine."""
    spec = copy.deepcopy(GOAL_SPEC)
    spec.update(assets=["a"], portfolios=[{"id": "p", "weights": [1.0]}], realReturns=False,
                monthlyContribution=0.0, annualFee=0.0, initialAmount=1.0, horizonYears=10, goalAmount=None)
    spec["lognormal"] = {"logMean": [0.005], "logVol": [0.045], "correlation": [[1.0]], "antithetic": False}
    ref = simulate_lognormal(spec, 0, REF_PATHS, seed=1)
    t = 120
    truth = math.exp(t * (0.005 + 0.045**2 / 2))
    se = ref["terminal"].std(ddof=1) / math.sqrt(REF_PATHS)
    assert abs(z_score(ref["terminal"].mean(), truth, se)) <= TOL
    assert np.isclose(ref["total_contributed"], 1.0)


def test_reference_student_t_keeps_the_covariance():
    """The reference's Student-t shocks have covariance equal to the scale matrix (methodology §3.3)."""
    rng = np.random.default_rng(3)
    factor = np.linalg.cholesky(np.array([[1.0, 0.5], [0.5, 1.0]]))
    n, nu = 400_000, 5.0
    x = (rng.standard_normal((n, 2)) @ factor.T) * np.sqrt((nu - 2) / rng.chisquare(nu, n))[:, None]
    assert np.allclose(np.cov(x.T), [[1.0, 0.5], [0.5, 1.0]], atol=0.02)

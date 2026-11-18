"""NumPy reference implementation of the engine's models (ADR-012), used as a test oracle.

Written from docs/methodology.md §2 and §3, independently of the Rust engine:
- random numbers: NumPy PCG64 (not ChaCha8), no antithetic pairs;
- correlated shocks: covariance factor from an SVD (not a Cholesky factor);
- Student-t: chi-square draws from NumPy (not Marsaglia-Tsang);
- vectorised over paths instead of path by path.

Input is the same EngineSpec JSON the engine reads (see engine/README.md). Not shipped.
"""

import numpy as np


def contribution_schedule(spec):
    """Monthly contributions, growing once a year by contributionGrowth."""
    months = 12 * spec["horizonYears"]
    years = np.arange(months) // 12
    return spec["monthlyContribution"] * (1.0 + spec["contributionGrowth"]) ** years


def covariance_factor(log_vol, correlation):
    """A with A @ A.T = diag(s) C diag(s), from an SVD (works for semi-definite matrices)."""
    cov = np.outer(log_vol, log_vol) * np.asarray(correlation)
    u, sing, _ = np.linalg.svd(cov)
    return u * np.sqrt(sing)


def run_plan(spec, portfolio_index, n_paths, monthly_growth):
    """Runs the monthly loop (methodology §2) for `n_paths` paths.

    `monthly_growth(t)` returns the (n_paths, k) growth factors 1 + r of month t (1-based).
    Returns terminal wealth, ruin flags and the total contributed.
    """
    weights = np.asarray(spec["portfolios"][portfolio_index]["weights"], dtype=float)
    fee_factor = 1.0 - spec["annualFee"] / 12.0
    contributions = contribution_schedule(spec)

    holdings = np.tile(spec["initialAmount"] * weights, (n_paths, 1))
    ruined = np.zeros(n_paths, dtype=bool)
    wealth = holdings.sum(axis=1)
    for t, c in enumerate(contributions, start=1):
        # 1-2: returns and growth; 3: fee.
        holdings *= monthly_growth(t) * fee_factor
        wealth = holdings.sum(axis=1)
        # 4: contribution split by target weights, or proportional withdrawal.
        if c >= 0:
            holdings += c * weights
            wealth = wealth + c
        else:
            after = wealth + c
            newly_ruined = after <= 0
            ruined |= newly_ruined
            scale = np.where(newly_ruined | (wealth <= 0), 0.0, after / np.where(wealth > 0, wealth, 1.0))
            holdings *= scale[:, None]
            wealth = holdings.sum(axis=1)
        # 5: rebalance.
        rule = spec["rebalancing"]
        if rule == "monthly" or (rule == "yearly" and t % 12 == 0):
            holdings = wealth[:, None] * weights
    wealth = np.where(ruined, 0.0, wealth)
    return {
        "paths": n_paths,
        "terminal": wealth,
        "ruined": ruined,
        "total_contributed": spec["initialAmount"] + contributions.sum(),
    }


def _parametric(spec, key, rng, n_paths, nu=None):
    """Monthly growth of the lognormal (nu None) or Student-t model."""
    params = spec[key]
    deflator = np.log1p(spec["inflationMonthly"]) if spec["realReturns"] else 0.0
    mean = np.asarray(params["logMean"]) - deflator
    factor = covariance_factor(np.asarray(params["logVol"]), params["correlation"])
    k = len(mean)

    def growth(_t):
        shocks = rng.standard_normal((n_paths, k)) @ factor.T
        if nu is not None:
            # One chi-square per path-month, shared by the assets; scaled to keep the covariance.
            shocks *= np.sqrt((nu - 2.0) / rng.chisquare(nu, n_paths))[:, None]
        return np.exp(mean + shocks)

    return growth


def simulate_lognormal(spec, portfolio_index, n_paths, seed):
    rng = np.random.default_rng(seed)
    return run_plan(spec, portfolio_index, n_paths, _parametric(spec, "lognormal", rng, n_paths))


def simulate_student_t(spec, portfolio_index, n_paths, seed):
    rng = np.random.default_rng(seed)
    nu = spec["studentT"]["degreesOfFreedom"]
    return run_plan(spec, portfolio_index, n_paths, _parametric(spec, "studentT", rng, n_paths, nu))


def historical_growth(spec):
    """(months, k) growth factors, deflated month by month for real returns (engine README)."""
    h = spec["historical"]
    growth = 1.0 + np.asarray(h["returns"], dtype=float)
    if spec["realReturns"]:
        inflation = h["inflation"] if h["inflation"] is not None else [spec["inflationMonthly"]] * len(growth)
        growth = growth / (1.0 + np.asarray(inflation))[:, None]
    return growth


def simulate_bootstrap(spec, portfolio_index, n_paths, seed, block_length):
    """Stationary bootstrap (Politis & Romano 1994) with mean block length `block_length`."""
    rng = np.random.default_rng(seed)
    growth = historical_growth(spec)
    months = len(growth)
    position = np.zeros(n_paths, dtype=np.int64)

    def next_growth(t):
        nonlocal position
        restart = np.ones(n_paths, dtype=bool) if t == 1 else rng.random(n_paths) < 1.0 / block_length
        position = np.where(restart, rng.integers(0, months, n_paths), (position + 1) % months)
        return growth[position]

    return run_plan(spec, portfolio_index, n_paths, next_growth)


def replay(spec, portfolio_index):
    """Every overlapping window of the horizon, in order (methodology §3.4); one path per window."""
    growth = historical_growth(spec)
    horizon = 12 * spec["horizonYears"]
    windows = len(growth) - horizon + 1
    if windows < 1:
        raise ValueError("history shorter than the horizon")
    return run_plan(spec, portfolio_index, windows, lambda t: growth[np.arange(windows) + t - 1])

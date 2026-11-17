//! Validation cases V3 (Black–Scholes), V5 (bootstrap mean) and V9 (antithetic variance
//! reduction per metric), methodology §4.1 and §6.

use engine::models::bootstrap::BootstrapModel;
use engine::models::historical::HistoricalGrowth;
use engine::models::MonthlyReturns;
use engine::seed::{rng_for, BatchKey};
use engine::spec::ModelKind;
use serde_json::json;

mod common;
use common::report::{check, z_check, Case};
use common::*;

/// V3: a European call under the risk-neutral lognormal (drift r − σ²/2) priced by Monte Carlo
/// from the engine's terminal wealth equals the Black–Scholes price.
#[test]
fn v3_european_call_matches_black_scholes() {
    let (s0, strike, r, vol, years) = (100.0_f64, 105.0_f64, 0.03_f64, 0.2_f64, 2u32);
    let t = years as f64;
    let n = 200_000;
    let mut spec = single_asset_spec((r - vol * vol / 2.0) / 12.0, vol / 12f64.sqrt(), years, n, true);
    spec["initialAmount"] = json!(s0);
    let out = run_all(&engine(&spec), ModelKind::Lognormal, 0);
    let discount = (-r * t).exp();
    let payoffs: Vec<f64> = out.terminal_wealth.iter().map(|w| discount * (w - strike).max(0.0)).collect();
    let pairs = pair_averages(&payoffs);
    let (price, se) = (mean(&payoffs), sample_sd(&pairs) / (pairs.len() as f64).sqrt());

    let d1 = ((s0 / strike).ln() + (r + vol * vol / 2.0) * t) / (vol * t.sqrt());
    let d2 = d1 - vol * t.sqrt();
    let bs = s0 * norm_cdf(d1) - strike * discount * norm_cdf(d2);
    let (z, pass) = z_check(price, bs, se, SE_TOLERANCE);
    check(Case {
        id: "V3",
        name: "European call (risk-neutral lognormal) = Black–Scholes price",
        category: "closed-form",
        pass,
        tolerance: "within 4 SE".into(),
        expected: format!("{bs:.4}"),
        measured: format!("{price:.4} ± {se:.4} (z = {z:.2})"),
        details: Some(format!("S0 {s0}, K {strike}, r {r}, σ {vol}, T {t} y, {n} antithetic paths, monthly steps")),
    });
}

/// V5: the stationary bootstrap's marginal distribution is uniform over historical months, so the
/// mean of resampled monthly returns equals the historical mean.
#[test]
fn v5_bootstrap_mean_equals_historical_mean() {
    let history = synthetic_history(240, 2);
    let model = BootstrapModel::new(HistoricalGrowth::new(&history, None), None);
    let mut rng = rng_for(BatchKey { master_seed: 5, model_index: 1, portfolio_index: 0, batch_index: 0 });
    let (paths, months) = (20_000, 120);
    let mut per_path: Vec<Vec<f64>> = (0..2).map(|_| Vec::with_capacity(paths)).collect();
    let mut growth = [0.0; 2];
    for _ in 0..paths {
        let mut cursor = model.start_path(&mut rng);
        let mut sums = [0.0; 2];
        for _ in 0..months {
            model.next_month(&mut rng, &mut cursor, &mut growth);
            sums.iter_mut().zip(&growth).for_each(|(s, g)| *s += g - 1.0);
        }
        per_path.iter_mut().zip(sums).for_each(|(v, s)| v.push(s / months as f64));
    }
    let mut zs = Vec::new();
    for (a, averages) in per_path.iter().enumerate() {
        let truth = mean(&history.iter().map(|row| row[a]).collect::<Vec<_>>());
        zs.push(z_check(mean(averages), truth, sample_sd(averages) / (paths as f64).sqrt(), SE_TOLERANCE).0);
    }
    check(Case {
        id: "V5",
        name: "Bootstrap: mean of resampled monthly returns = historical mean",
        category: "statistical",
        pass: zs.iter().all(|z| z.abs() <= SE_TOLERANCE),
        tolerance: "each asset within 4 SE".into(),
        expected: "historical mean of each of 2 assets".into(),
        measured: format!("z = {:.2}, {:.2}", zs[0], zs[1]),
        details: Some(format!("240-month synthetic history, block length {:.2} (automatic), {paths} paths × {months} months", model.block_length())),
    });
}

/// Estimates of one run, per metric.
fn metric_estimates(spec: &serde_json::Value) -> [f64; 5] {
    let out = run_all(&engine(spec), ModelKind::Lognormal, 0);
    let w = &out.terminal_wealth;
    let mut sorted = w.clone();
    sorted.sort_by(f64::total_cmp);
    let mut dd: Vec<f64> = out.max_drawdown.iter().map(|&x| x as f64).collect();
    dd.sort_by(f64::total_cmp);
    let q = |xs: &[f64], p: f64| engine::summary::quantile_sorted(xs, p);
    [
        mean(w),
        w.iter().filter(|&&x| x >= 30_000.0).count() as f64 / w.len() as f64,
        q(&sorted, 0.05),
        q(&dd, 0.5),
        q(&dd, 0.95),
    ]
}

/// V9: variance of each estimator over many seeds, independent paths vs. antithetic pairs at the
/// same path count. Factor = Var(independent) / Var(antithetic); > 1 means antithetic helps.
#[test]
fn v9_antithetic_variance_reduction_per_metric() {
    const NAMES: [&str; 5] = ["terminal mean", "goal probability", "5th percentile", "median max drawdown", "95th pct max drawdown"];
    let seeds = 300;
    let mut runs: [Vec<[f64; 5]>; 2] = [Vec::new(), Vec::new()];
    for (slot, antithetic) in [false, true].into_iter().enumerate() {
        for seed in 0..seeds {
            let mut spec = base_spec();
            spec["lognormal"]["antithetic"] = json!(antithetic);
            spec["pathCount"] = json!(2000);
            spec["seed"] = json!(format!("{}", 50_000 + seed));
            runs[slot].push(metric_estimates(&spec));
        }
    }
    let variance = |rows: &[[f64; 5]], k: usize| sample_sd(&rows.iter().map(|r| r[k]).collect::<Vec<_>>()).powi(2);
    let factors: Vec<f64> = (0..5).map(|k| variance(&runs[0], k) / variance(&runs[1], k)).collect();
    // ln of a ratio of two sample variances with R−1 df each has SE ≈ √(2/(R−1) · 2).
    let ln_se = (4.0 / (seeds - 1) as f64).sqrt();
    let significant = |f: f64| f.ln() > SE_TOLERANCE * ln_se;
    let summary: Vec<String> = NAMES.iter().zip(&factors).map(|(n, f)| format!("{n} ×{f:.2}")).collect();
    check(Case {
        id: "V9",
        name: "Antithetic variance reduction per metric",
        category: "statistical",
        pass: significant(factors[0]) && significant(factors[1]),
        tolerance: format!("terminal mean and goal probability: ln(factor) > 4 SE ({:.2})", SE_TOLERANCE * ln_se),
        expected: "factor > 1 for the mean and a central probability; ≈ 1 for tail quantiles (the pair partner of a \
                   5% tail path is almost never in the same tail: indicator correlation ≈ −p/(1−p)); drawdown may be ≤ 1"
            .into(),
        measured: summary.join(", "),
        details: Some(format!(
            "{seeds} seeds × 2,000 paths, 10 years, 60/40, monthly contributions. Decision: antithetic stays on for the \
             parametric models; for metrics with factor ≤ 1 (drawdown) the intervals use the measured within-pair design \
             effect (n_eff < N, app/src/sim/stats.ts), so they are honest, not narrowed."
        )),
    });
}

//! Statistical validation suite (docs/methodology.md §6). Tolerance: 4 standard errors.
//! Every case is recorded for the validation report (`common::report`).

use engine::convert::arithmetic_to_monthly_log;
use engine::models::lognormal::LognormalModel;
use engine::seed::{rng_for, BatchKey};
use engine::spec::ModelKind;
use serde_json::json;

mod common;
use common::report::{check, record_extra, z_check, Case};
use common::*;

fn exact_case(id: &str, name: &str, worst: f64, expected: String) {
    check(Case {
        id,
        name,
        category: "closed-form",
        pass: worst < 1e-12,
        tolerance: "relative error < 1e-12".into(),
        expected,
        measured: format!("largest relative error {worst:.1e}"),
        details: None,
    });
}

/// V1: zero volatility, constant monthly return, monthly contributions → annuity formula.
#[test]
fn v1_zero_volatility_matches_annuity_formula() {
    let r: f64 = 0.004;
    let (w0, c, t) = (1000.0, 100.0, 120);
    let mut spec = single_asset_spec(r.ln_1p(), 0.0, 10, 2, true);
    spec["initialAmount"] = json!(w0);
    spec["monthlyContribution"] = json!(c);
    spec["batchSize"] = json!(2);
    let out = run_all(&engine(&spec), ModelKind::Lognormal, 0);
    let g = (1.0 + r).powi(t);
    let exact = w0 * g + c * (g - 1.0) / r;
    let worst = out.terminal_wealth.iter().map(|w| ((w - exact) / exact).abs()).fold(0.0, f64::max);
    exact_case("V1", "Zero volatility: annuity formula", worst, format!("W_T = {exact:.6}"));
}

/// V1 for a two-asset portfolio rebalanced monthly: the portfolio return is the weighted return.
#[test]
fn v1_two_assets_rebalanced_monthly_use_weighted_return() {
    let (r1, r2, w1) = (0.006_f64, 0.002_f64, 0.7);
    let mut spec = base_spec();
    spec["lognormal"] = json!({
        "logMean": [r1.ln_1p(), r2.ln_1p()], "logVol": [0.0, 0.0],
        "correlation": [[1.0, 0.0], [0.0, 1.0]], "antithetic": false
    });
    spec["portfolios"] = json!([{ "id": "p", "weights": [w1, 1.0 - w1] }]);
    spec["pathCount"] = json!(3);
    spec["batchSize"] = json!(3);
    let out = run_all(&engine(&spec), ModelKind::Lognormal, 0);
    let rp = w1 * r1 + (1.0 - w1) * r2;
    let g = (1.0 + rp).powi(120);
    let exact = 10000.0 * g + 100.0 * (g - 1.0) / rp;
    let worst = ((out.terminal_wealth[0] - exact) / exact).abs();
    exact_case("V1b", "Zero volatility, two assets rebalanced monthly: weighted return", worst, format!("W_T = {exact:.6}"));
}

/// V4: the bootstrap over a constant-return history gives the same exact answer as V1.
#[test]
fn v4_bootstrap_on_constant_series_matches_annuity_formula() {
    let r = 0.004;
    let mut spec = single_asset_spec(0.0, 0.0, 10, 4, false);
    spec["historical"] = json!({ "returns": vec![vec![r]; 60], "inflation": null, "blockLength": null });
    spec["initialAmount"] = json!(1000.0);
    spec["monthlyContribution"] = json!(100.0);
    spec["batchSize"] = json!(4);
    let out = run_all(&engine(&spec), ModelKind::Bootstrap, 0);
    let g = (1.0_f64 + r).powi(120);
    let exact = 1000.0 * g + 100.0 * (g - 1.0) / r;
    let worst = out.terminal_wealth.iter().map(|w| ((w - exact) / exact).abs()).fold(0.0, f64::max);
    exact_case("V4", "Bootstrap on a constant series: annuity formula", worst, format!("W_T = {exact:.6}"));
}

fn v2_check(antithetic: bool) {
    let (m, s, years) = (0.005, 0.045, 20);
    let t = (years * 12) as f64;
    let n = 100_000;
    let out = run_all(&engine(&single_asset_spec(m, s, years, n, antithetic)), ModelKind::Lognormal, 0);
    let w = &out.terminal_wealth;

    // Mean, with the standard error from pair averages under antithetic sampling (methodology §4.1).
    let samples = if antithetic { pair_averages(w) } else { w.clone() };
    let se_mean = sample_sd(&samples) / (samples.len() as f64).sqrt();
    let (z_mean, _) = z_check(mean(w), (t * (m + s * s / 2.0)).exp(), se_mean, SE_TOLERANCE);

    // Median: P(W_T >= exp(Tm)) = 1/2. Binomial SE on N/2 is conservative under antithetic.
    let n_eff = if antithetic { n as f64 / 2.0 } else { n as f64 };
    let median = (t * m).exp();
    let above = w.iter().filter(|&&x| x >= median).count() as f64 / n as f64;
    let (z_median, _) = z_check(above, 0.5, (0.25 / n_eff).sqrt(), SE_TOLERANCE);

    // Goal probability P(W_T >= G) = Φ((Tm − ln G) / (σ√T)).
    let goal: f64 = 2.5;
    let p_true = norm_cdf((t * m - goal.ln()) / (s * t.sqrt()));
    let p_hat = w.iter().filter(|&&x| x >= goal).count() as f64 / n as f64;
    let (z_goal, _) = z_check(p_hat, p_true, (p_true * (1.0 - p_true) / n_eff).sqrt(), SE_TOLERANCE);

    let worst = z_mean.abs().max(z_median.abs()).max(z_goal.abs());
    check(Case {
        id: if antithetic { "V2b" } else { "V2" },
        name: if antithetic {
            "Lognormal closed forms (mean, median, goal probability), antithetic pairs"
        } else {
            "Lognormal closed forms (mean, median, goal probability), independent paths"
        },
        category: "closed-form",
        pass: worst <= SE_TOLERANCE,
        tolerance: "each within 4 SE".into(),
        expected: format!("mean {:.5}, P(W ≥ median) 0.5, P(W ≥ 2.5) {p_true:.5}", (t * (m + s * s / 2.0)).exp()),
        measured: format!("mean {:.5} (z {z_mean:.2}), {above:.4} (z {z_median:.2}), {p_hat:.5} (z {z_goal:.2})", mean(w)),
        details: Some(format!("{n} paths, {years} years, m = {m}, σ = {s} per month")),
    });
}

/// V2: one asset, lognormal, closed-form mean, median and goal probability.
#[test]
fn v2_lognormal_closed_forms_independent_paths() {
    v2_check(false);
}

#[test]
fn v2_lognormal_closed_forms_antithetic_pairs() {
    v2_check(true);
}

/// V6: sample correlation of simulated monthly log returns ≈ target correlation.
#[test]
fn v6_simulated_correlation_matches_target() {
    let corr = vec![vec![1.0, 0.6, -0.3], vec![0.6, 1.0, 0.1], vec![-0.3, 0.1, 1.0]];
    let model = LognormalModel::new(&[0.004, 0.002, 0.001], &[0.05, 0.02, 0.03], &corr, 0.0, None).unwrap();
    let mut rng = rng_for(BatchKey { master_seed: 7, model_index: 0, portfolio_index: 0, batch_index: 0 });
    let n = 200_000;
    let mut xs: Vec<Vec<f64>> = (0..3).map(|_| Vec::with_capacity(n)).collect();
    let (mut plus, mut minus) = ([0.0; 3], [0.0; 3]);
    for _ in 0..n {
        model.fill_pair(&mut rng, &mut plus, &mut minus);
        for k in 0..3 {
            xs[k].push(plus[k].ln());
        }
    }
    let mut worst = 0.0_f64;
    for i in 0..3 {
        for j in (i + 1)..3 {
            let (mi, mj) = (mean(&xs[i]), mean(&xs[j]));
            let cov: f64 = xs[i].iter().zip(&xs[j]).map(|(a, b)| (a - mi) * (b - mj)).sum::<f64>() / n as f64;
            let rho = cov / (sample_sd(&xs[i]) * sample_sd(&xs[j]));
            let target = corr[i][j];
            worst = worst.max(z_check(rho, target, (1.0 - target * target) / (n as f64).sqrt(), SE_TOLERANCE).0.abs());
        }
    }
    let z_vol = z_check(sample_sd(&xs[0]), 0.05, 0.05 / (2.0 * n as f64).sqrt(), SE_TOLERANCE).0;
    check(Case {
        id: "V6",
        name: "Lognormal: simulated correlation and volatility = target",
        category: "statistical",
        pass: worst <= SE_TOLERANCE && z_vol.abs() <= SE_TOLERANCE,
        tolerance: "each within 4 SE".into(),
        expected: "ρ = (0.6, −0.3, 0.1), σ₁ = 0.05".into(),
        measured: format!("largest |z| for ρ {worst:.2}, z for σ₁ {z_vol:.2}"),
        details: Some(format!("{n} monthly draws")),
    });
}

/// V7: RMSE of the V2 mean estimate falls like N^(-1/2).
#[test]
fn v7_error_converges_at_root_n() {
    let (m, s, years) = (0.005, 0.045, 5);
    let t = (years * 12) as f64;
    let truth = (t * (m + s * s / 2.0)).exp();
    let sd_true = truth * ((t * s * s).exp() - 1.0).sqrt();
    let sizes = [1_000u32, 4_000, 16_000, 64_000];
    let seeds = 24;
    let mut points = Vec::new();
    let mut report_points = Vec::new();
    for &n in &sizes {
        let mut sq = 0.0;
        for seed in 0..seeds {
            let mut spec = single_asset_spec(m, s, years, n, false);
            spec["seed"] = json!(format!("{}", 1000 + seed));
            let out = run_all(&engine(&spec), ModelKind::Lognormal, 0);
            sq += (mean(&out.terminal_wealth) - truth).powi(2);
        }
        let rmse = (sq / seeds as f64).sqrt();
        points.push(((n as f64).ln(), rmse.ln()));
        report_points.push(json!({ "n": n, "absError": rmse, "standardError": sd_true / (n as f64).sqrt() }));
    }
    let (mx, my) = (mean(&points.iter().map(|p| p.0).collect::<Vec<_>>()), mean(&points.iter().map(|p| p.1).collect::<Vec<_>>()));
    let slope = points.iter().map(|p| (p.0 - mx) * (p.1 - my)).sum::<f64>()
        / points.iter().map(|p| (p.0 - mx).powi(2)).sum::<f64>();
    record_extra("convergence", "V7", json!({
        "caseId": "V7",
        "label": "Lognormal terminal mean: RMSE over 24 seeds vs. path count",
        "points": report_points,
        "fittedSlope": slope,
    }));
    check(Case {
        id: "V7",
        name: "Convergence: error of the mean falls like N^(−1/2)",
        category: "convergence",
        pass: (-0.65..=-0.35).contains(&slope),
        tolerance: "log-log slope in [−0.65, −0.35]".into(),
        expected: "slope −0.5".into(),
        measured: format!("slope {slope:.3}"),
        details: Some("N = 1,000 … 64,000, 24 seeds each".into()),
    });
}

fn determinism_spec() -> serde_json::Value {
    let mut spec = with_student_t(base_spec(), 5.0);
    let history: Vec<Vec<f64>> = (0..240)
        .map(|i| {
            let x = i as f64;
            vec![0.01 * (x * 0.7).sin() + 0.004, 0.003 * (x * 1.3).cos() + 0.002]
        })
        .collect();
    spec["historical"] = json!({ "returns": history, "inflation": vec![0.002; 240], "blockLength": null });
    spec["portfolios"] = json!([{ "id": "a", "weights": [0.6, 0.4] }, { "id": "b", "weights": [0.2, 0.8] }]);
    spec["pathCount"] = json!(8000);
    spec["horizonYears"] = json!(5);
    spec["batchSize"] = json!(50);
    spec["realReturns"] = json!(true);
    spec
}

fn fingerprint(out: &engine::batch::BatchOutput) -> Vec<u64> {
    out.terminal_wealth.iter().map(|x| x.to_bits())
        .chain(out.yearly_wealth.iter().map(|x| x.to_bits() as u64))
        .chain(out.max_drawdown.iter().map(|x| x.to_bits() as u64))
        .chain(out.flags.iter().map(|&x| x as u64))
        .collect()
}

/// Each "worker" owns its own engine and runs batches in reverse strided order; results are
/// merged by batch index (ADR-004).
fn run_with_workers(spec_json: &str, model: ModelKind, portfolio: usize, workers: usize) -> engine::batch::BatchOutput {
    let batches = engine::batch::Engine::from_json(spec_json).unwrap().batch_count_for(model);
    let mut slots: Vec<Option<engine::batch::BatchOutput>> = (0..batches).map(|_| None).collect();
    let results: Vec<Vec<(usize, engine::batch::BatchOutput)>> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..workers)
            .map(|w| {
                s.spawn(move || {
                    let e = engine::batch::Engine::from_json(spec_json).unwrap();
                    (0..batches).rev().filter(|b| b % workers == w).map(|b| (b, e.run_batch(model, portfolio, b).unwrap())).collect()
                })
            })
            .collect();
        handles.into_iter().map(|h| h.join().unwrap()).collect()
    });
    for (b, out) in results.into_iter().flatten() {
        slots[b] = Some(out);
    }
    let mut merged = engine::batch::BatchOutput::default();
    slots.into_iter().for_each(|out| merged.append(out.unwrap()));
    merged
}

/// V10: same seed → bit-identical output for any batch order and any number of workers.
#[test]
fn v10_bit_identical_across_batch_orders_and_worker_counts() {
    let spec = determinism_spec();
    let spec_json = spec.to_string();
    let mut mismatches = Vec::new();
    for model in ModelKind::ALL {
        for portfolio in 0..2 {
            let reference = fingerprint(&run_all(&engine(&spec), model, portfolio));
            for workers in [2usize, 3, 8] {
                if fingerprint(&run_with_workers(&spec_json, model, portfolio, workers)) != reference {
                    mismatches.push(format!("{model:?}/{portfolio}/{workers}"));
                }
            }
        }
    }
    check(Case {
        id: "V10",
        name: "Determinism: bit-identical output for 1, 2, 3 and 8 workers in any batch order",
        category: "determinism",
        pass: mismatches.is_empty(),
        tolerance: "bit-identical".into(),
        expected: "identical bits for all 4 models × 2 portfolios × 3 worker counts".into(),
        measured: if mismatches.is_empty() { "identical".into() } else { format!("differs: {}", mismatches.join(", ")) },
        details: None,
    });
}

/// V12: arithmetic annual inputs → monthly log parameters reproduce the entered mean and volatility.
#[test]
fn v12_parameter_conversion_reproduces_annual_moments() {
    let (a, s) = (0.07, 0.15);
    let (m, sigma) = arithmetic_to_monthly_log(a, s);
    // Exact identities of the lognormal.
    let (m_a, v_a) = (12.0 * m, 12.0 * sigma * sigma);
    assert!(((m_a + v_a / 2.0).exp() - (1.0 + a)).abs() < 1e-12);
    assert!(((1.0 + a).powi(2) * (v_a.exp() - 1.0) - s * s).abs() < 1e-12);

    // Simulated one-year returns.
    let n = 200_000;
    let out = run_all(&engine(&single_asset_spec(m, sigma, 1, n, false)), ModelKind::Lognormal, 0);
    let annual: Vec<f64> = out.terminal_wealth.iter().map(|w| w - 1.0).collect();
    let (mu_hat, sd_hat) = (mean(&annual), sample_sd(&annual));
    let z_mean = z_check(mu_hat, a, sd_hat / (n as f64).sqrt(), SE_TOLERANCE).0;
    let m4 = annual.iter().map(|x| (x - mu_hat).powi(4)).sum::<f64>() / n as f64;
    let se_sd = ((m4 - sd_hat.powi(4)) / (4.0 * sd_hat * sd_hat * n as f64)).sqrt();
    let z_sd = z_check(sd_hat, s, se_sd, SE_TOLERANCE).0;
    check(Case {
        id: "V12",
        name: "Parameter conversion: simulated annual mean and volatility = entered values",
        category: "statistical",
        pass: z_mean.abs() <= SE_TOLERANCE && z_sd.abs() <= SE_TOLERANCE,
        tolerance: "each within 4 SE".into(),
        expected: format!("mean {a}, volatility {s}"),
        measured: format!("mean {mu_hat:.5} (z {z_mean:.2}), volatility {sd_hat:.5} (z {z_sd:.2})"),
        details: Some(format!("{n} one-year paths")),
    });
}

/// V12 lockstep vector: the TypeScript conversion test (app/src/sim/convert.test.ts) uses the same numbers.
#[test]
fn v12_conversion_golden_vector() {
    let (m, sigma) = arithmetic_to_monthly_log(0.07, 0.15);
    assert!((m - 0.004827314171).abs() < 1e-11, "{m}");
    assert!((sigma - 0.040271740340).abs() < 1e-11, "{sigma}");
}

/// V13: golden vectors. A change here means the random stream changed: bump ENGINE_VERSION.
/// The same spec file and values are checked against the wasm build by
/// `validation/wasm_golden.mjs` and `app/src/workers/workerCore.test.ts`.
#[test]
fn v13_golden_vectors() {
    let mut rng = rng_for(BatchKey { master_seed: 1, model_index: 0, portfolio_index: 0, batch_index: 0 });
    use rand_core::Rng;
    assert_eq!(rng.next_u64(), GOLDEN_FIRST_U64);

    let e = engine::batch::Engine::from_json(include_str!("data/golden_spec.json")).unwrap();
    let golden: serde_json::Value = serde_json::from_str(include_str!("data/golden_values.json")).unwrap();
    let mut failures = Vec::new();
    for c in golden["cases"].as_array().unwrap() {
        let model = ModelKind::from_id(c["model"].as_str().unwrap()).unwrap();
        let out = e.run_batch(model, c["portfolio"].as_u64().unwrap() as usize, c["batch"].as_u64().unwrap() as usize).unwrap();
        let got: Vec<String> = out.terminal_wealth[..3].iter().map(|x| x.to_bits().to_string()).collect();
        let want: Vec<String> = c["firstTerminalBits"].as_array().unwrap().iter().map(|b| b.as_str().unwrap().to_string()).collect();
        if got != want {
            failures.push(format!("{model:?}: got {got:?} ({:?})", &out.terminal_wealth[..3]));
        }
    }
    check(Case {
        id: "V13",
        name: "Golden vectors (native): fixed seeds reproduce stored output bits",
        category: "golden",
        pass: failures.is_empty(),
        tolerance: "bit-identical".into(),
        expected: format!("{} stored cases (all 4 models)", golden["cases"].as_array().unwrap().len()),
        measured: if failures.is_empty() { "identical".into() } else { failures.join("; ") },
        details: Some("tests/data/golden_spec.json, tests/data/golden_values.json".into()),
    });
}

const GOLDEN_FIRST_U64: u64 = 7692555058625243270;

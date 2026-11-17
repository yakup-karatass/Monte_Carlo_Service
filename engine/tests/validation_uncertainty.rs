//! Parameter uncertainty (iteration 3, CORE-3, methodology §3.6): with `meanEstimationMonths` = E,
//! every path of the lognormal and Student-t models draws its own monthly log-mean vector once,
//! from the sampling distribution of an estimated mean, N(m, Σ/E) with Σ = diag(σ)·C·diag(σ).
//!
//! Closed form for one asset, no cash flows: ln W_T = T·m + T·δ + Σ shocks, δ ~ N(0, σ²/E), so
//! ln W_T ~ N(T·m, T·σ² + T²·σ²/E): the shock and mean-error variances add.

use engine::spec::{EngineSpec, ModelKind};
use serde_json::{json, Value};

mod common;
use common::report::{check, z_check, Case};
use common::*;

fn uncertain(mut spec: Value, section: &str, months: f64) -> Value {
    spec[section]["meanEstimationMonths"] = json!(months);
    spec
}

/// V14: lognormal closed forms (mean, median, goal probability) with the total variance.
fn v14_check(antithetic: bool) {
    let (m, s, years, e) = (0.005, 0.045, 20, 240.0);
    let t = (years * 12) as f64;
    let n = 100_000;
    let spec = uncertain(single_asset_spec(m, s, years, n, antithetic), "lognormal", e);
    let w = run_all(&engine(&spec), ModelKind::Lognormal, 0).terminal_wealth;
    let var = t * s * s + t * t * s * s / e;

    let samples = if antithetic { pair_averages(&w) } else { w.clone() };
    let se_mean = sample_sd(&samples) / (samples.len() as f64).sqrt();
    let mean_true = (t * m + var / 2.0).exp();
    let (z_mean, _) = z_check(mean(&w), mean_true, se_mean, SE_TOLERANCE);

    let n_eff = if antithetic { n as f64 / 2.0 } else { n as f64 };
    let above = w.iter().filter(|&&x| x >= (t * m).exp()).count() as f64 / n as f64;
    let (z_median, _) = z_check(above, 0.5, (0.25 / n_eff).sqrt(), SE_TOLERANCE);

    let goal: f64 = 2.5;
    let p_true = norm_cdf((t * m - goal.ln()) / var.sqrt());
    let p_hat = w.iter().filter(|&&x| x >= goal).count() as f64 / n as f64;
    let (z_goal, _) = z_check(p_hat, p_true, (p_true * (1.0 - p_true) / n_eff).sqrt(), SE_TOLERANCE);

    let worst = z_mean.abs().max(z_median.abs()).max(z_goal.abs());
    check(Case {
        id: if antithetic { "V14b" } else { "V14" },
        name: if antithetic {
            "Parameter uncertainty, lognormal closed forms (mean, median, goal probability), antithetic pairs"
        } else {
            "Parameter uncertainty, lognormal closed forms (mean, median, goal probability), independent paths"
        },
        category: "closed-form",
        pass: worst <= SE_TOLERANCE,
        tolerance: "each within 4 SE".into(),
        expected: format!("mean {mean_true:.5}, P(W ≥ median) 0.5, P(W ≥ 2.5) {p_true:.5}"),
        measured: format!("mean {:.5} (z {z_mean:.2}), {above:.4} (z {z_median:.2}), {p_hat:.5} (z {z_goal:.2})", mean(&w)),
        details: Some(format!(
            "{n} paths, {years} years, m = {m}, σ = {s} per month, mean estimated from E = {e} months: \
             Var(ln W) = Tσ² + T²σ²/E"
        )),
    });
}

#[test]
fn v14_parameter_uncertainty_lognormal_independent_paths() {
    v14_check(false);
}

#[test]
fn v14_parameter_uncertainty_lognormal_antithetic_pairs() {
    v14_check(true);
}

/// Student-t: ln W_T is still centred on T·m, and its variance is Tσ² + T²σ²/E.
#[test]
fn student_t_parameter_uncertainty_keeps_median_and_adds_variance() {
    let (m, s, years, e, n) = (0.005, 0.045, 10, 120.0, 100_000);
    let t = (years * 12) as f64;
    let mut spec = with_student_t(single_asset_spec(m, s, years, n, true), 5.0);
    spec["lognormal"] = json!(null);
    let spec = uncertain(spec, "studentT", e);
    let logs: Vec<f64> = run_all(&engine(&spec), ModelKind::StudentT, 0).terminal_wealth.iter().map(|w| w.ln()).collect();
    let above = logs.iter().filter(|&&x| x >= t * m).count() as f64 / n as f64;
    assert_within_se("median", above, 0.5, (0.25 / (n as f64 / 2.0)).sqrt());
    // Var of the sample variance ≈ (μ4 − σ⁴)/N; antithetic pairs are perfectly negatively
    // correlated in ln W − T·m, so their squares are equal: use N/2 effective samples.
    let centred: Vec<f64> = logs.iter().map(|x| (x - t * m).powi(2)).collect();
    let var_hat = mean(&centred);
    let se = sample_sd(&centred) / (n as f64 / 2.0).sqrt();
    assert_within_se("variance of ln W", var_hat, t * s * s + t * t * s * s / e, se);
}

#[test]
fn mean_shift_is_drawn_once_per_path() {
    // Zero monthly volatility in the shocks is not possible without zeroing Σ, so check the
    // structure instead: with a tiny E the paths spread far more than with a huge E.
    let base = single_asset_spec(0.005, 0.045, 10, 2000, false);
    let spread = |e: f64| {
        let logs: Vec<f64> = run_all(&engine(&uncertain(base.clone(), "lognormal", e)), ModelKind::Lognormal, 0)
            .terminal_wealth
            .iter()
            .map(|w| w.ln())
            .collect();
        sample_sd(&logs)
    };
    let t = 120.0_f64;
    let (wide, narrow) = (spread(12.0), spread(1e9));
    assert!((narrow - 0.045 * t.sqrt()).abs() < 0.05, "narrow {narrow}");
    let expected_wide = (t * 0.045 * 0.045 + t * t * 0.045 * 0.045 / 12.0).sqrt();
    assert!((wide - expected_wide).abs() < 0.1 * expected_wide, "wide {wide} vs {expected_wide}");
}

#[test]
fn absent_and_null_estimation_months_keep_the_old_stream() {
    let base = base_spec();
    let mut with_null = base.clone();
    with_null["lognormal"]["meanEstimationMonths"] = json!(null);
    let a = engine(&base).run_batch(ModelKind::Lognormal, 0, 1).unwrap();
    let b = engine(&with_null).run_batch(ModelKind::Lognormal, 0, 1).unwrap();
    assert_eq!(a, b);
    let c = engine(&uncertain(base, "lognormal", 360.0)).run_batch(ModelKind::Lognormal, 0, 1).unwrap();
    assert_ne!(a.terminal_wealth, c.terminal_wealth);
}

#[test]
fn uncertain_runs_are_deterministic_per_seed() {
    let spec = uncertain(base_spec(), "lognormal", 360.0);
    let a = engine(&spec).run_batch(ModelKind::Lognormal, 0, 2).unwrap();
    let b = engine(&spec).run_batch(ModelKind::Lognormal, 0, 2).unwrap();
    assert_eq!(a, b);
}

#[test]
fn antithetic_pairs_mirror_the_mean_shift() {
    // One asset, zero contributions: ln W of paths 2j and 2j+1 are mirrored around T·m.
    let (m, years) = (0.005, 5);
    let spec = uncertain(single_asset_spec(m, 0.045, years, 1000, true), "lognormal", 60.0);
    let w = run_all(&engine(&spec), ModelKind::Lognormal, 0).terminal_wealth;
    let centre = (years * 12) as f64 * m;
    for pair in w.chunks(2) {
        assert!((pair[0].ln() + pair[1].ln() - 2.0 * centre).abs() < 1e-9);
    }
}

#[test]
fn estimation_months_are_validated() {
    for bad in [json!(0.0), json!(-5.0), json!(0.5)] {
        let spec = uncertain(base_spec(), "lognormal", 1.0);
        let mut spec = spec;
        spec["lognormal"]["meanEstimationMonths"] = bad.clone();
        let errors = EngineSpec::parse(&spec.to_string()).unwrap_err();
        assert!(errors.iter().any(|e| e.contains("meanEstimationMonths")), "{bad}: {errors:?}");
    }
    let mut t = with_student_t(base_spec(), 5.0);
    t["studentT"]["meanEstimationMonths"] = json!(0.0);
    assert!(EngineSpec::parse(&t.to_string()).unwrap_err().iter().any(|e| e.contains("studentT: meanEstimationMonths")));
}

#[test]
fn bootstrap_and_replay_ignore_parameter_uncertainty() {
    let mut spec = uncertain(base_spec(), "lognormal", 120.0);
    spec["historical"] = json!({ "returns": synthetic_history(240, 2), "inflation": null, "blockLength": null });
    let mut plain = spec.clone();
    plain["lognormal"]["meanEstimationMonths"] = json!(null);
    for model in [ModelKind::Bootstrap, ModelKind::Replay] {
        assert_eq!(engine(&spec).run_batch(model, 0, 0).unwrap(), engine(&plain).run_batch(model, 0, 0).unwrap());
    }
}

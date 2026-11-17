//! Validation of the iteration-2 models: correlated Student-t (methodology §3.3) and
//! historical sequence replay (§3.4).

use engine::models::lognormal::LognormalModel;
use engine::models::student_t::{ChiSquared, StudentTModel};
use engine::seed::{rng_for, BatchKey};
use engine::spec::{EngineSpec, ModelKind};
use serde_json::json;

mod common;
use common::report::{check, z_check, Case};
use common::*;

fn rng(seed: u64) -> rand_chacha::ChaCha8Rng {
    rng_for(BatchKey { master_seed: seed, model_index: 2, portfolio_index: 0, batch_index: 0 })
}

#[test]
fn student_t_spec_is_optional_and_validated() {
    // Specs without the field still parse (the golden spec has none).
    assert!(EngineSpec::parse(&base_spec_json()).unwrap().student_t.is_none());
    let ok = with_student_t(base_spec(), 5.0);
    assert_eq!(EngineSpec::parse(&ok.to_string()).unwrap().student_t.unwrap().degrees_of_freedom, 5.0);
    for bad in [2.0, 1.5, f64::INFINITY] {
        let mut v = with_student_t(base_spec(), 5.0);
        v["studentT"]["degreesOfFreedom"] = json!(if bad.is_finite() { json!(bad) } else { json!(1e9) });
        let errs = EngineSpec::parse(&v.to_string()).unwrap_err().join("\n");
        assert!(errs.contains("degreesOfFreedom"), "{bad}: {errs}");
    }
}

#[test]
fn chi_squared_sampler_has_mean_nu_and_variance_two_nu() {
    for nu in [3.0, 5.0, 7.5, 30.0] {
        let dist = ChiSquared::new(nu);
        let mut r = rng(nu as u64);
        let n = 400_000;
        let xs: Vec<f64> = (0..n).map(|_| dist.sample(&mut r)).collect();
        let (m, sd) = (mean(&xs), sample_sd(&xs));
        assert_within_se(&format!("chi2({nu}) mean"), m, nu, sd / (n as f64).sqrt());
        let m4 = xs.iter().map(|x| (x - m).powi(4)).sum::<f64>() / n as f64;
        let se_var = ((m4 - sd.powi(4)) / n as f64).sqrt();
        assert_within_se(&format!("chi2({nu}) variance"), sd * sd, 2.0 * nu, se_var);
    }
}

fn student_log_returns(nu: f64, n: usize) -> Vec<Vec<f64>> {
    let corr = vec![vec![1.0, 0.6, -0.3], vec![0.6, 1.0, 0.1], vec![-0.3, 0.1, 1.0]];
    let model = StudentTModel::new(&[0.004, 0.002, 0.001], &[0.05, 0.02, 0.03], &corr, nu, 0.0, None).unwrap();
    let mut r = rng(11);
    let mut xs: Vec<Vec<f64>> = (0..3).map(|_| Vec::with_capacity(2 * n)).collect();
    let (mut plus, mut minus) = ([0.0; 3], [0.0; 3]);
    for _ in 0..n {
        model.fill_pair(&mut r, &mut plus, &mut minus);
        for k in 0..3 {
            xs[k].push(plus[k].ln());
        }
    }
    xs
}

/// V6 for the Student-t model: the covariance of monthly log returns equals diag(σ)·C·diag(σ)
/// (the √((ν−2)/ν) scaling, methodology §3.3).
#[test]
fn v6t_student_t_covariance_matches_target() {
    let vol = [0.05, 0.02, 0.03];
    let corr = [[1.0, 0.6, -0.3], [0.6, 1.0, 0.1], [-0.3, 0.1, 1.0]];
    let n = 400_000;
    let xs = student_log_returns(5.0, n);
    let mut worst = 0.0_f64;
    for i in 0..3 {
        for j in i..3 {
            let (mi, mj) = (mean(&xs[i]), mean(&xs[j]));
            let products: Vec<f64> = xs[i].iter().zip(&xs[j]).map(|(a, b)| (a - mi) * (b - mj)).collect();
            let se = sample_sd(&products) / (n as f64).sqrt();
            let (z, _) = z_check(mean(&products), vol[i] * vol[j] * corr[i][j], se, SE_TOLERANCE);
            worst = worst.max(z.abs());
        }
    }
    check(Case {
        id: "V6t",
        name: "Student-t (ν = 5): simulated covariance of monthly log returns = target Σ",
        category: "statistical",
        pass: worst <= SE_TOLERANCE,
        tolerance: "every entry within 4 SE".into(),
        expected: "Σ = diag(σ)·C·diag(σ), 3 assets".into(),
        measured: format!("largest |z| = {worst:.2} over 6 entries"),
        details: Some(format!("{n} monthly draws, seed 11")),
    });
}

/// Student-t tails are fatter than the lognormal's (excess kurtosis of monthly log returns).
#[test]
fn student_t_kurtosis_exceeds_lognormal() {
    let n = 400_000;
    let t = excess_kurtosis(&student_log_returns(5.0, n)[0]);
    let normal = LognormalModel::new(&[0.004], &[0.05], &[vec![1.0]], 0.0, None).unwrap();
    let mut r = rng(12);
    let (mut p, mut m) = ([0.0], [0.0]);
    let logs: Vec<f64> = (0..n).map(|_| { normal.fill_pair(&mut r, &mut p, &mut m); p[0].ln() }).collect();
    let ln = excess_kurtosis(&logs);
    // Lognormal: excess kurtosis 0 ± √(24/n) ≈ 0.008. Student-t ν = 5: theoretical 6 (heavy-tailed estimate).
    check(Case {
        id: "T1",
        name: "Student-t (ν = 5) has fatter tails than the lognormal",
        category: "statistical",
        pass: t > ln + 1.0 && ln.abs() < 4.0 * (24.0 / n as f64).sqrt(),
        tolerance: "kurtosis_t > kurtosis_lognormal + 1; lognormal within 4 SE of 0".into(),
        expected: "excess kurtosis: t ≈ 6 (theory), lognormal 0".into(),
        measured: format!("t {t:.2}, lognormal {ln:.4}"),
        details: None,
    });
}

#[test]
fn student_t_antithetic_pairs_mirror_the_shock() {
    let model = StudentTModel::new(&[0.004, 0.001], &[0.05, 0.02], &[vec![1.0, 0.3], vec![0.3, 1.0]], 5.0, 0.0, None).unwrap();
    let mut r = rng(3);
    let (mut plus, mut minus) = ([0.0; 2], [0.0; 2]);
    for _ in 0..100 {
        model.fill_pair(&mut r, &mut plus, &mut minus);
        for (k, m) in [0.004_f64, 0.001].iter().enumerate() {
            let (a, b) = (plus[k].ln() - m, minus[k].ln() - m);
            assert!((a + b).abs() < 1e-12, "{a} vs {b}");
        }
    }
}

/// Student-t terminal median: the log of terminal wealth is a sum of symmetric shocks, so
/// P(W_T ≥ exp(T·m)) = 1/2 exactly (closed form, like V2).
#[test]
fn t2_student_t_terminal_median_closed_form() {
    let (m, s, years, n) = (0.005, 0.045, 10, 100_000);
    let mut spec = with_student_t(single_asset_spec(m, s, years, n, true), 5.0);
    spec["lognormal"] = json!(null);
    let out = run_all(&engine(&spec), ModelKind::StudentT, 0);
    let median = ((years * 12) as f64 * m).exp();
    let above = out.terminal_wealth.iter().filter(|&&x| x >= median).count() as f64 / n as f64;
    let se = (0.25 / (n as f64 / 2.0)).sqrt();
    let (z, pass) = z_check(above, 0.5, se, SE_TOLERANCE);
    check(Case {
        id: "T2",
        name: "Student-t terminal median = exp(T·m)",
        category: "closed-form",
        pass,
        tolerance: "within 4 SE (binomial, N/2 pairs)".into(),
        expected: "P(W_T ≥ exp(T·m)) = 0.5".into(),
        measured: format!("{above:.4} (z = {z:.2})"),
        details: Some(format!("{n} antithetic paths, {years} years, ν = 5")),
    });
}

fn replay_spec(history: Vec<Vec<f64>>, years: u32) -> serde_json::Value {
    let mut v = single_asset_spec(0.0, 0.0, years, 2, false);
    v["lognormal"] = json!(null);
    v["historical"] = json!({ "returns": history, "inflation": null, "blockLength": 6.0 });
    v["batchSize"] = json!(50);
    v
}

/// R1: replay runs the plan over every overlapping window, in order, and reproduces the
/// compounded historical growth of each window exactly.
#[test]
fn r1_replay_windows_compound_history_exactly() {
    let history: Vec<Vec<f64>> = synthetic_history(130, 1);
    let mut spec = replay_spec(history.clone(), 5);
    spec["monthlyContribution"] = json!(10.0);
    let e = engine(&spec);
    let windows = 130 - 60 + 1;
    assert_eq!(e.info().replay_windows, windows);
    assert_eq!(e.paths_for(ModelKind::Replay), windows);
    assert_eq!(e.batch_count_for(ModelKind::Replay), windows.div_ceil(50));
    let out = run_all(&e, ModelKind::Replay, 0);
    assert_eq!(out.path_count, windows);
    let mut worst = 0.0_f64;
    for w in 0..windows {
        let mut wealth = 1.0;
        for row in &history[w..w + 60] {
            wealth = wealth * (1.0 + row[0]) + 10.0;
        }
        worst = worst.max(((out.terminal_wealth[w] - wealth) / wealth).abs());
    }
    check(Case {
        id: "R1",
        name: "Historical replay reproduces each window's compounded growth",
        category: "closed-form",
        pass: worst < 1e-12,
        tolerance: "relative error < 1e-12".into(),
        expected: format!("{windows} windows of 60 months, W = W·(1+r_t) + c"),
        measured: format!("largest relative error {worst:.1e}"),
        details: None,
    });
}

#[test]
fn replay_deflates_by_the_months_inflation() {
    let history = vec![vec![0.01]; 36];
    let mut spec = replay_spec(history, 2);
    spec["historical"]["inflation"] = json!(vec![0.01; 36]);
    spec["realReturns"] = json!(true);
    let out = run_all(&engine(&spec), ModelKind::Replay, 0);
    assert_eq!(out.path_count, 13);
    assert!(out.terminal_wealth.iter().all(|w| (w - 1.0).abs() < 1e-12), "{:?}", out.terminal_wealth);
}

#[test]
fn replay_with_history_shorter_than_horizon_is_an_error() {
    let e = engine(&replay_spec(vec![vec![0.01]; 30], 3));
    assert_eq!(e.info().replay_windows, 0);
    assert_eq!(e.batch_count_for(ModelKind::Replay), 0);
    let err = e.run_batch(ModelKind::Replay, 0, 0).unwrap_err();
    assert!(err.contains("shorter than the horizon"), "{err}");
}

#[test]
fn model_codes_are_stable() {
    let codes: Vec<u64> = [ModelKind::Lognormal, ModelKind::Bootstrap, ModelKind::StudentT, ModelKind::Replay]
        .iter()
        .map(|m| m.index())
        .collect();
    assert_eq!(codes, vec![0, 1, 2, 3]);
    assert_eq!(ModelKind::from_id("studentT").unwrap(), ModelKind::StudentT);
    assert_eq!(ModelKind::from_id("replay").unwrap(), ModelKind::Replay);
    assert_eq!(ModelKind::StudentT.id(), "studentT");
}

#[test]
fn student_t_needs_its_spec_section() {
    let e = engine(&base_spec());
    assert!(e.run_batch(ModelKind::StudentT, 0, 0).unwrap_err().contains("Student-t"));
}

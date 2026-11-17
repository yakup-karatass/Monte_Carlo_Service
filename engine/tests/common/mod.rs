//! Shared test helpers: spec builders and statistical tolerances.
#![allow(dead_code)]

use engine::batch::{BatchOutput, Engine};
use engine::spec::ModelKind;
use serde_json::{json, Value};

pub mod report;

/// Tolerance used by the validation suite (methodology §6): 4 standard errors.
pub const SE_TOLERANCE: f64 = 4.0;

pub fn base_spec() -> Value {
    json!({
        "specVersion": "1",
        "assets": ["equity", "bonds"],
        "lognormal": {
            "logMean": [0.005, 0.002],
            "logVol": [0.045, 0.015],
            "correlation": [[1.0, 0.2], [0.2, 1.0]],
            "antithetic": true
        },
        "historical": null,
        "realReturns": false,
        "inflationMonthly": 0.0,
        "portfolios": [{ "id": "p1", "weights": [0.6, 0.4] }],
        "horizonYears": 10,
        "initialAmount": 10000.0,
        "monthlyContribution": 100.0,
        "contributionGrowth": 0.0,
        "annualFee": 0.0,
        "rebalancing": "monthly",
        "goalAmount": 30000.0,
        "pathCount": 4000,
        "batchSize": 1000,
        "seed": "12345"
    })
}

pub fn base_spec_json() -> String {
    base_spec().to_string()
}

/// One asset, lognormal, no cash flows, no fees: the V2 closed-form case.
pub fn single_asset_spec(log_mean: f64, log_vol: f64, years: u32, paths: u32, antithetic: bool) -> Value {
    let mut v = base_spec();
    v["assets"] = json!(["a"]);
    v["lognormal"] = json!({
        "logMean": [log_mean], "logVol": [log_vol], "correlation": [[1.0]], "antithetic": antithetic
    });
    v["portfolios"] = json!([{ "id": "p", "weights": [1.0] }]);
    v["horizonYears"] = json!(years);
    v["monthlyContribution"] = json!(0.0);
    v["initialAmount"] = json!(1.0);
    v["goalAmount"] = json!(null);
    v["pathCount"] = json!(paths);
    v
}

pub fn engine(spec: &Value) -> Engine {
    Engine::from_json(&spec.to_string()).expect("valid spec")
}

/// Runs every batch of one (model, portfolio) in index order and concatenates the outputs.
pub fn run_all(engine: &Engine, model: ModelKind, portfolio: usize) -> BatchOutput {
    let mut all = BatchOutput::default();
    for b in 0..engine.batch_count_for(model) {
        all.append(engine.run_batch(model, portfolio, b).expect("batch runs"));
    }
    all
}

pub fn mean(xs: &[f64]) -> f64 {
    xs.iter().sum::<f64>() / xs.len() as f64
}

pub fn sample_sd(xs: &[f64]) -> f64 {
    let m = mean(xs);
    (xs.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (xs.len() as f64 - 1.0)).sqrt()
}

/// Pair averages of consecutive values (antithetic pairs are stored as paths 2j, 2j+1).
pub fn pair_averages(xs: &[f64]) -> Vec<f64> {
    xs.as_chunks::<2>().0.iter().map(|[a, b]| 0.5 * (a + b)).collect()
}

/// Standard normal CDF.
pub fn norm_cdf(x: f64) -> f64 {
    0.5 * erfc(-x / std::f64::consts::SQRT_2)
}

/// Complementary error function, Chebyshev approximation `erfcc` from Numerical Recipes
/// (fractional error < 1.2e-7 everywhere), ample for 4-SE tolerances.
pub fn erfc(x: f64) -> f64 {
    let z = x.abs();
    let t = 1.0 / (1.0 + 0.5 * z);
    let r = t * (-z * z - 1.26551223
        + t * (1.00002368
            + t * (0.37409196
                + t * (0.09678418
                    + t * (-0.18628806
                        + t * (0.27886807
                            + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))))
        .exp();
    if x >= 0.0 { r } else { 2.0 - r }
}

pub fn assert_within_se(name: &str, estimate: f64, truth: f64, se: f64) {
    let z = (estimate - truth) / se;
    assert!(
        z.abs() <= SE_TOLERANCE,
        "{name}: estimate {estimate} vs truth {truth}, SE {se}, z = {z:.2}"
    );
}

/// `base_spec` with a Student-t section using the lognormal parameters and `nu` degrees of freedom.
pub fn with_student_t(mut v: Value, nu: f64) -> Value {
    let mut t = v["lognormal"].clone();
    t["degreesOfFreedom"] = json!(nu);
    v["studentT"] = t;
    v
}

/// Sample excess kurtosis (moment estimator).
pub fn excess_kurtosis(xs: &[f64]) -> f64 {
    let n = xs.len() as f64;
    let m = mean(xs);
    let m2 = xs.iter().map(|x| (x - m).powi(2)).sum::<f64>() / n;
    let m4 = xs.iter().map(|x| (x - m).powi(4)).sum::<f64>() / n;
    m4 / (m2 * m2) - 3.0
}

/// Deterministic test history: `months` rows of `k` returns (sine waves plus LCG noise).
pub fn synthetic_history(months: usize, k: usize) -> Vec<Vec<f64>> {
    let mut s: u64 = 7;
    (0..months)
        .map(|t| {
            (0..k)
                .map(|a| {
                    s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                    let noise = (s >> 11) as f64 / 2f64.powi(53) - 0.5;
                    0.004 + 0.002 * a as f64 + 0.01 * ((t as f64) * (0.3 + a as f64)).sin() + 0.04 * noise / (1.0 + a as f64)
                })
                .collect()
        })
        .collect()
}

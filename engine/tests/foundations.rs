//! Unit-level tests of seeding, linear algebra, cash-flow plan and spec validation.

use engine::linalg::cholesky;
use engine::plan::CashFlowPlan;
use engine::seed::{batch_seed, splitmix64, BatchKey};
use engine::spec::EngineSpec;

mod common;
use common::base_spec_json;

#[test]
fn splitmix64_matches_reference_vector() {
    // Reference values of SplitMix64 (Steele, Lea & Flood 2014) seeded with 0:
    // successive outputs when the state is advanced by the golden gamma.
    assert_eq!(splitmix64(0), 0xE220A8397B1DCDAF);
    assert_eq!(splitmix64(0x9E3779B97F4A7C15), 0x6E789E6AA1B965F4);
}

#[test]
fn batch_seed_differs_for_every_key_component() {
    let base = BatchKey { master_seed: 42, model_index: 0, portfolio_index: 0, batch_index: 0 };
    let variants = [
        BatchKey { master_seed: 43, ..base },
        BatchKey { model_index: 1, ..base },
        BatchKey { portfolio_index: 1, ..base },
        BatchKey { batch_index: 1, ..base },
    ];
    let s0 = batch_seed(base);
    for v in variants {
        assert_ne!(batch_seed(v), s0, "{v:?}");
    }
    // Swapping components must not collide either.
    let a = batch_seed(BatchKey { model_index: 1, ..base });
    let b = batch_seed(BatchKey { portfolio_index: 1, ..base });
    assert_ne!(a, b);
}

#[test]
fn cholesky_reconstructs_matrix() {
    let c = vec![vec![1.0, 0.5, 0.2], vec![0.5, 1.0, 0.3], vec![0.2, 0.3, 1.0]];
    let l = cholesky(&c).expect("positive definite");
    for i in 0..3 {
        for j in 0..3 {
            let s: f64 = (0..3).map(|k| l[i * 3 + k] * l[j * 3 + k]).sum();
            assert!((s - c[i][j]).abs() < 1e-12);
        }
    }
}

#[test]
fn cholesky_accepts_perfect_correlation_and_rejects_indefinite() {
    let perfect = vec![vec![1.0, 1.0], vec![1.0, 1.0]];
    assert!(cholesky(&perfect).is_ok());
    let bad = vec![vec![1.0, 0.9, -0.9], vec![0.9, 1.0, 0.9], vec![-0.9, 0.9, 1.0]];
    assert!(cholesky(&bad).is_err());
}

#[test]
fn contribution_schedule_grows_yearly_and_sums() {
    let plan = CashFlowPlan::new(1000.0, 100.0, 0.10, 24);
    assert_eq!(plan.contribution(1), 100.0);
    assert_eq!(plan.contribution(12), 100.0);
    assert!((plan.contribution(13) - 110.0).abs() < 1e-12);
    assert!((plan.total_contributed() - (1000.0 + 1200.0 + 1320.0)).abs() < 1e-9);
}

#[test]
fn valid_spec_parses() {
    let spec = EngineSpec::parse(&base_spec_json()).expect("valid");
    assert_eq!(spec.assets.len(), 2);
    assert_eq!(spec.master_seed().unwrap(), 12345);
}

#[test]
fn validation_reports_readable_errors() {
    let mut v: serde_json::Value = serde_json::from_str(&base_spec_json()).unwrap();
    v["portfolios"][0]["weights"] = serde_json::json!([0.7, 0.7]);
    v["horizonYears"] = serde_json::json!(0);
    v["seed"] = serde_json::json!("not-a-number");
    let errs = EngineSpec::parse(&v.to_string()).unwrap_err();
    let joined = errs.join("\n");
    assert!(joined.contains("weights"), "{joined}");
    assert!(joined.contains("horizonYears"), "{joined}");
    assert!(joined.contains("seed"), "{joined}");
}

#[test]
fn validation_rejects_indefinite_correlation_and_odd_antithetic_batch() {
    let mut v: serde_json::Value = serde_json::from_str(&base_spec_json()).unwrap();
    v["lognormal"]["correlation"] = serde_json::json!([[1.0, 1.5], [1.5, 1.0]]);
    v["batchSize"] = serde_json::json!(999);
    let errs = EngineSpec::parse(&v.to_string()).unwrap_err().join("\n");
    assert!(errs.contains("correlation"), "{errs}");
    assert!(errs.contains("batchSize"), "{errs}");
}

#[test]
fn malformed_json_is_an_error_not_a_panic() {
    let errs = EngineSpec::parse("{ not json").unwrap_err();
    assert_eq!(errs.len(), 1);
}

/// The TypeScript layer reads the engine version from the generated wasm package.json,
/// which wasm-pack takes from Cargo.toml; the two must agree.
#[test]
fn crate_version_equals_engine_version() {
    assert_eq!(env!("CARGO_PKG_VERSION"), engine::ENGINE_VERSION);
}

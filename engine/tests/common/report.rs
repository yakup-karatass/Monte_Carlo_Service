//! Machine-readable validation results (ITERATION_2_BACKLOG A6).
//!
//! When `VALIDATION_OUT` names a directory, every checked case writes one JSON file there
//! (`case-<id>.json`, or `<kind>-<id>.json` for extra data such as convergence points).
//! `scripts/build-report.mjs` assembles them into `app/public/validation/report.json`.
//! One file per case avoids interleaved writes from parallel test threads.

use serde_json::{json, Value};

/// One validation case (fields of `ValidationCase` in app/src/contracts/types.ts).
pub struct Case<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub category: &'a str,
    pub pass: bool,
    pub tolerance: String,
    pub expected: String,
    pub measured: String,
    pub details: Option<String>,
}

fn write(file_stem: &str, value: &Value) {
    let Ok(dir) = std::env::var("VALIDATION_OUT") else { return };
    let path = std::path::Path::new(&dir).join(format!("{file_stem}.json"));
    std::fs::write(&path, serde_json::to_string_pretty(value).expect("serialisable"))
        .unwrap_or_else(|e| panic!("cannot write {}: {e}", path.display()));
}

/// Records the case, then fails the test if it did not pass.
pub fn check(case: Case) {
    let mut value = json!({
        "id": case.id,
        "name": case.name,
        "category": case.category,
        "status": if case.pass { "pass" } else { "fail" },
        "tolerance": case.tolerance,
        "expected": case.expected,
        "measured": case.measured,
    });
    if let Some(d) = &case.details {
        value["details"] = json!(d);
    }
    write(&format!("case-{}", case.id), &value);
    assert!(case.pass, "{} {}: expected {}, measured {} ({})", case.id, case.name, case.expected, case.measured, case.tolerance);
}

/// Records extra report data (`kind` = "convergence", ...).
pub fn record_extra(kind: &str, id: &str, value: Value) {
    write(&format!("{kind}-{id}"), &value);
}

/// z-score of an estimate against the truth, and whether it is within `tol` standard errors.
pub fn z_check(estimate: f64, truth: f64, se: f64, tol: f64) -> (f64, bool) {
    let z = (estimate - truth) / se;
    (z, z.abs() <= tol)
}

//! Conversion of user-facing arithmetic annual assumptions to monthly log parameters
//! (methodology §3.1 notation warning, ADR-016, validation V12).
//!
//! The production conversion runs in TypeScript (`app/src/sim/convert.ts`) when the
//! engine spec is built; this copy exists for the native validation test V12 and the
//! engine CLI. Both are pinned to the same golden vector.

/// For an arithmetic annual expected return `a` and annual volatility `s`:
/// σ_A² = ln(1 + s²/(1+a)²), m_A = ln(1+a) − σ_A²/2, monthly m = m_A/12, σ_m = √(σ_A²/12).
/// Returns `(log_mean, log_vol)` per month.
pub fn arithmetic_to_monthly_log(a: f64, s: f64) -> (f64, f64) {
    let var_annual = libm::log1p(s * s / ((1.0 + a) * (1.0 + a)));
    let mean_annual = libm::log1p(a) - var_annual / 2.0;
    (mean_annual / 12.0, (var_annual / 12.0).sqrt())
}

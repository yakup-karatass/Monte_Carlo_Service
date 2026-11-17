//! Range and consistency checks of an `EngineSpec` (architectural_design §12:
//! the engine rejects out-of-range values rather than producing nonsense).

use crate::linalg::cholesky;
use crate::spec::{EngineSpec, HistoricalSpec, MAX_ASSETS, SPEC_VERSION};

const WEIGHT_SUM_TOLERANCE: f64 = 1e-6;
const MIN_HISTORY_MONTHS: usize = 24;
const MAX_PATHS: u32 = 10_000_000;
const MAX_BATCH: u32 = 100_000;
/// Student-t needs ν > 2 for a finite covariance; above ~1000 it is the normal distribution.
const MIN_DEGREES_OF_FREEDOM: f64 = 2.0;
const MAX_DEGREES_OF_FREEDOM: f64 = 1000.0;
/// Parameter uncertainty: a mean estimated from less than one month of data is meaningless.
const MIN_ESTIMATION_MONTHS: f64 = 1.0;

/// Returns human-readable errors; empty = valid.
pub fn validate(spec: &EngineSpec) -> Vec<String> {
    let mut errors = Vec::new();
    let k = spec.assets.len();

    if spec.spec_version != SPEC_VERSION {
        errors.push(format!("specVersion must be \"{SPEC_VERSION}\", got \"{}\"", spec.spec_version));
    }
    if k == 0 || k > MAX_ASSETS {
        errors.push(format!("assets: between 1 and {MAX_ASSETS} assets required, got {k}"));
    }
    let mut ids = spec.assets.clone();
    ids.sort();
    ids.dedup();
    if ids.len() != k {
        errors.push("assets: ids must be unique".into());
    }
    if spec.lognormal.is_none() && spec.student_t.is_none() && spec.historical.is_none() {
        errors.push("at least one of lognormal, studentT or historical must be given".into());
    }
    if let Some(l) = &spec.lognormal {
        let p = Parametric { label: "lognormal", log_mean: &l.log_mean, log_vol: &l.log_vol, correlation: &l.correlation, antithetic: l.antithetic, mean_estimation_months: l.mean_estimation_months };
        validate_parametric(&p, k, spec, &mut errors);
    }
    if let Some(t) = &spec.student_t {
        let p = Parametric { label: "studentT", log_mean: &t.log_mean, log_vol: &t.log_vol, correlation: &t.correlation, antithetic: t.antithetic, mean_estimation_months: t.mean_estimation_months };
        validate_parametric(&p, k, spec, &mut errors);
        if !(t.degrees_of_freedom.is_finite() && t.degrees_of_freedom > MIN_DEGREES_OF_FREEDOM && t.degrees_of_freedom <= MAX_DEGREES_OF_FREEDOM) {
            errors.push(format!(
                "studentT: degreesOfFreedom must be greater than {MIN_DEGREES_OF_FREEDOM} and at most {MAX_DEGREES_OF_FREEDOM}"
            ));
        }
    }
    if let Some(h) = &spec.historical {
        validate_historical(h, k, &mut errors);
    }
    validate_portfolios(spec, k, &mut errors);
    validate_plan(spec, &mut errors);
    validate_run_size(spec, &mut errors);
    if let Err(e) = spec.master_seed() {
        errors.push(e);
    }
    errors
}

/// The parameters shared by the lognormal and Student-t sections.
struct Parametric<'a> {
    label: &'static str,
    log_mean: &'a [f64],
    log_vol: &'a [f64],
    correlation: &'a [Vec<f64>],
    antithetic: bool,
    mean_estimation_months: Option<f64>,
}

fn validate_parametric(p: &Parametric, k: usize, spec: &EngineSpec, errors: &mut Vec<String>) {
    let label = p.label;
    if p.log_mean.len() != k || p.log_vol.len() != k {
        errors.push(format!("{label}: logMean and logVol need {k} entries"));
    }
    if p.log_mean.iter().any(|m| !m.is_finite() || m.abs() > 0.5) {
        errors.push(format!("{label}: logMean must be finite and within ±0.5 per month"));
    }
    if p.log_vol.iter().any(|s| !s.is_finite() || *s < 0.0 || *s > 1.0) {
        errors.push(format!("{label}: logVol must be within 0..1 per month"));
    }
    validate_correlation(label, p.correlation, k, errors);
    if p.mean_estimation_months.is_some_and(|e| !(e.is_finite() && e >= MIN_ESTIMATION_MONTHS)) {
        errors.push(format!("{label}: meanEstimationMonths must be at least {MIN_ESTIMATION_MONTHS} (or null)"));
    }
    if p.antithetic && !(spec.batch_size.is_multiple_of(2) && spec.path_count.is_multiple_of(2)) {
        errors.push("batchSize and pathCount must be even when antithetic sampling is on".into());
    }
}

fn validate_correlation(label: &str, c: &[Vec<f64>], k: usize, errors: &mut Vec<String>) {
    if c.len() != k || c.iter().any(|row| row.len() != k) {
        errors.push(format!("{label}: correlation must be {k}×{k}"));
        return;
    }
    for i in 0..k {
        if (c[i][i] - 1.0).abs() > 1e-9 {
            errors.push(format!("{label}: correlation diagonal must be 1"));
            return;
        }
        for j in 0..k {
            if !c[i][j].is_finite() || c[i][j].abs() > 1.0 || (c[i][j] - c[j][i]).abs() > 1e-9 {
                errors.push(format!("{label}: correlation must be symmetric with entries in [−1, 1]"));
                return;
            }
        }
    }
    if let Err(e) = cholesky(c) {
        errors.push(format!("{label}: correlation {e}"));
    }
}

fn validate_historical(h: &HistoricalSpec, k: usize, errors: &mut Vec<String>) {
    let months = h.returns.len();
    if months < MIN_HISTORY_MONTHS {
        errors.push(format!("historical: at least {MIN_HISTORY_MONTHS} months required, got {months}"));
    }
    if h.returns.iter().any(|row| row.len() != k) {
        errors.push(format!("historical: every month needs {k} returns"));
    }
    if h.returns.iter().flatten().any(|r| !r.is_finite() || *r <= -1.0) {
        errors.push("historical: returns must be finite and greater than −100%".into());
    }
    if let Some(infl) = &h.inflation {
        if infl.len() != months {
            errors.push("historical: inflation must have one value per month".into());
        }
        if infl.iter().any(|i| !i.is_finite() || *i <= -1.0) {
            errors.push("historical: inflation must be finite and greater than −100%".into());
        }
    }
    if let Some(b) = h.block_length {
        if !b.is_finite() || b < 1.0 || b > months as f64 {
            errors.push("historical: blockLength must be between 1 and the number of months".into());
        }
    }
}

fn validate_portfolios(spec: &EngineSpec, k: usize, errors: &mut Vec<String>) {
    if spec.portfolios.is_empty() || spec.portfolios.len() > MAX_ASSETS {
        errors.push(format!("portfolios: between 1 and {MAX_ASSETS} required"));
    }
    for p in &spec.portfolios {
        if p.weights.len() != k {
            errors.push(format!("portfolio \"{}\": weights need {k} entries", p.id));
            continue;
        }
        if p.weights.iter().any(|w| !w.is_finite() || *w < 0.0) {
            errors.push(format!("portfolio \"{}\": weights must be non-negative", p.id));
        }
        let sum: f64 = p.weights.iter().sum();
        if (sum - 1.0).abs() > WEIGHT_SUM_TOLERANCE {
            errors.push(format!("portfolio \"{}\": weights must sum to 1, got {sum}", p.id));
        }
    }
}

fn validate_plan(spec: &EngineSpec, errors: &mut Vec<String>) {
    if !(1..=50).contains(&spec.horizon_years) {
        errors.push(format!("horizonYears must be 1..50, got {}", spec.horizon_years));
    }
    if !spec.initial_amount.is_finite() || spec.initial_amount < 0.0 {
        errors.push("initialAmount must be a non-negative number".into());
    }
    if !spec.monthly_contribution.is_finite() {
        errors.push("monthlyContribution must be a number".into());
    }
    if spec.initial_amount <= 0.0 && spec.monthly_contribution <= 0.0 {
        errors.push("initialAmount or monthlyContribution must be positive".into());
    }
    if !spec.contribution_growth.is_finite() || !(-0.5..=1.0).contains(&spec.contribution_growth) {
        errors.push("contributionGrowth must be within −50%..100% per year".into());
    }
    if !spec.annual_fee.is_finite() || !(0.0..=0.1).contains(&spec.annual_fee) {
        errors.push("annualFee must be within 0..10% per year".into());
    }
    if !spec.inflation_monthly.is_finite() || !(-0.05..=0.05).contains(&spec.inflation_monthly) {
        errors.push("inflationMonthly must be within ±5% per month".into());
    }
    if let Some(g) = spec.goal_amount {
        if !g.is_finite() || g <= 0.0 {
            errors.push("goalAmount must be a positive number".into());
        }
    }
}

fn validate_run_size(spec: &EngineSpec, errors: &mut Vec<String>) {
    if !(1..=MAX_PATHS).contains(&spec.path_count) {
        errors.push(format!("pathCount must be 1..{MAX_PATHS}"));
    }
    if !(1..=MAX_BATCH).contains(&spec.batch_size) {
        errors.push(format!("batchSize must be 1..{MAX_BATCH}"));
    }
}

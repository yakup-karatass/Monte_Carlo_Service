//! `engine-calibrate <snapshot.json> [horizonYears] [paths] [--fixed-mean]`: calibration backtest
//! (methodology §8). For every January start month with at least 10 years of earlier data and a
//! full horizon after it, the parameters are estimated from the data BEFORE the start (expanding
//! window), the horizon is simulated, and the realized historical outcome is checked against the
//! simulated 5th–95th percentile band. Prints the report's `calibration` entries as JSON.
//!
//! Plan: 1 invested at the start, no contributions, no fee, nominal, 60/40 equity/10-year
//! Treasury rebalanced monthly (equal weights if those assets are missing).
//!
//! Parameter uncertainty (methodology §3.6) is on, as in the app: the lognormal and Student-t
//! paths draw their means from N(m̂, Σ̂/E) with E = the months of data before the start.
//! `--fixed-mean` turns it off (the pre-0.3.0 behaviour), for before/after comparisons.

use engine::batch::{BatchOutput, Engine};
use engine::spec::ModelKind;
use engine::summary::quantile_sorted;
use serde_json::{json, Value};

const MIN_ESTIMATION_MONTHS: usize = 120;
const STUDENT_T_DOF: f64 = 5.0;

struct Snapshot {
    months: Vec<String>,
    /// [month][asset], simple monthly returns.
    returns: Vec<Vec<f64>>,
    weights: Vec<f64>,
    id: String,
}

fn load(path: &str) -> Result<Snapshot, String> {
    let text = std::fs::read_to_string(path).map_err(|e| format!("cannot read {path}: {e}"))?;
    let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let months: Vec<String> = serde_json::from_value(v["months"].clone()).map_err(|e| e.to_string())?;
    let assets = v["assets"].as_array().ok_or("snapshot has no assets")?;
    let series: Vec<Vec<f64>> = assets
        .iter()
        .map(|a| serde_json::from_value(a["returns"].clone()).map_err(|e| e.to_string()))
        .collect::<Result<_, _>>()?;
    let ids: Vec<&str> = assets.iter().map(|a| a["id"].as_str().unwrap_or("")).collect();
    let mut weights = vec![0.0; ids.len()];
    match (ids.iter().position(|&i| i == "us_equity"), ids.iter().position(|&i| i == "us_treasury_10y")) {
        (Some(e), Some(b)) => (weights[e], weights[b]) = (0.6, 0.4),
        _ => weights.iter_mut().for_each(|w| *w = 1.0 / ids.len() as f64),
    }
    let returns = (0..months.len()).map(|t| series.iter().map(|s| s[t]).collect()).collect();
    Ok(Snapshot { months, returns, weights, id: v["snapshotId"].as_str().unwrap_or("?").to_string() })
}

/// Monthly log-return means, sample standard deviations and correlations (as app/src/sim/convert.ts).
/// `mean_estimation_months`: E for parameter uncertainty, or `None` (means taken as exact).
fn estimate(returns: &[Vec<f64>], mean_estimation_months: Option<f64>) -> Value {
    let n = returns.len() as f64;
    let k = returns[0].len();
    let logs: Vec<Vec<f64>> = returns.iter().map(|row| row.iter().map(|r| libm::log1p(*r)).collect()).collect();
    let mean: Vec<f64> = (0..k).map(|j| logs.iter().map(|r| r[j]).sum::<f64>() / n).collect();
    let cov = |i: usize, j: usize| logs.iter().map(|r| (r[i] - mean[i]) * (r[j] - mean[j])).sum::<f64>() / (n - 1.0);
    let vol: Vec<f64> = (0..k).map(|j| cov(j, j).sqrt()).collect();
    let corr: Vec<Vec<f64>> = (0..k)
        .map(|i| (0..k).map(|j| if i == j { 1.0 } else { (cov(i, j) / (vol[i] * vol[j])).clamp(-1.0, 1.0) }).collect())
        .collect();
    json!({ "logMean": mean, "logVol": vol, "correlation": corr, "antithetic": true, "meanEstimationMonths": mean_estimation_months })
}

fn plan_spec(snapshot: &Snapshot, history: &[Vec<f64>], years: usize, paths: usize, uncertainty: bool) -> Value {
    let parametric = estimate(history, uncertainty.then_some(history.len() as f64));
    let mut student_t = parametric.clone();
    student_t["degreesOfFreedom"] = json!(STUDENT_T_DOF);
    json!({
        "specVersion": "1",
        "assets": (0..snapshot.weights.len()).map(|i| format!("a{i}")).collect::<Vec<_>>(),
        "lognormal": parametric,
        "studentT": student_t,
        "historical": { "returns": history, "inflation": null, "blockLength": null },
        "realReturns": false, "inflationMonthly": 0.0,
        "portfolios": [{ "id": "p", "weights": snapshot.weights }],
        "horizonYears": years, "initialAmount": 1.0, "monthlyContribution": 0.0, "contributionGrowth": 0.0,
        "annualFee": 0.0, "rebalancing": "monthly", "goalAmount": null,
        "pathCount": paths, "batchSize": 1000, "seed": "8"
    })
}

fn run(engine: &Engine, model: ModelKind) -> Result<BatchOutput, String> {
    let mut all = BatchOutput::default();
    for b in 0..engine.batch_count_for(model) {
        all.append(engine.run_batch(model, 0, b)?);
    }
    Ok(all)
}

fn calibrate(snapshot: &Snapshot, years: usize, paths: usize, uncertainty: bool) -> Result<Value, String> {
    let horizon = 12 * years;
    let models = [ModelKind::Lognormal, ModelKind::StudentT, ModelKind::Bootstrap];
    // Per model: [below the band, inside, above].
    let mut counts = [[0usize; 3]; 3];
    let mut starts = Vec::new();
    for s in MIN_ESTIMATION_MONTHS..=snapshot.returns.len().saturating_sub(horizon) {
        if !snapshot.months[s].ends_with("-01") {
            continue;
        }
        let spec = plan_spec(snapshot, &snapshot.returns[..s], years, paths, uncertainty);
        let engine = Engine::from_json(&spec.to_string()).map_err(|e| e.join("; "))?;
        let mut future = spec.clone();
        future["historical"]["returns"] = json!(&snapshot.returns[s..s + horizon]);
        let realized = run(&Engine::from_json(&future.to_string()).map_err(|e| e.join("; "))?, ModelKind::Replay)?.terminal_wealth[0];
        for (m, model) in models.iter().enumerate() {
            let mut w = run(&engine, *model)?.terminal_wealth;
            w.sort_by(f64::total_cmp);
            let (lo, hi) = (quantile_sorted(&w, 0.05), quantile_sorted(&w, 0.95));
            counts[m][if realized < lo { 0 } else if realized > hi { 2 } else { 1 }] += 1;
        }
        starts.push(snapshot.months[s].clone());
    }
    let windows = starts.len();
    if windows == 0 {
        return Err("the snapshot is too short for a calibration backtest".into());
    }
    let parameters = if uncertainty {
        "Lognormal and Student-t paths draw their means from the estimation error (E = months before the start); \
         the bootstrap has none."
    } else {
        "Means taken as exact (no parameter uncertainty)."
    };
    // Kept under the validation page's 600-character limit, with the per-model suffix below.
    let note = format!(
        "Snapshot {}: {windows} January starts {}..{}; parameters from all earlier months (expanding window, at least \
         {MIN_ESTIMATION_MONTHS}). 60/40, monthly rebalancing, nominal, lump sum. {parameters} Overlapping {years}-year \
         windows: about {} independent outcomes, so one decade moves many windows at once. Model error is not covered.",
        snapshot.id,
        starts[0],
        starts[windows - 1],
        effective_windows(windows, years)
    );
    let rows: Vec<Value> = models
        .iter()
        .zip(counts)
        .map(|(model, [below, inside, above])| {
            let note = format!("{note} Realized outcome below the band in {below}, above it in {above} of {windows} windows.");
            json!({
                "model": model.id(),
                "horizonYears": years,
                "windows": windows,
                "coverage90": inside as f64 / windows as f64,
                "note": note,
                "snapshotId": snapshot.id,
                "effectiveWindows": effective_windows(windows, years),
                "parameterUncertainty": uncertainty && *model != ModelKind::Bootstrap,
            })
        })
        .collect();
    Ok(Value::Array(rows))
}

/// Overlapping yearly starts of an H-year horizon: about windows / H independent outcomes.
fn effective_windows(windows: usize, years: usize) -> usize {
    windows.div_ceil(years)
}

fn main() -> std::process::ExitCode {
    let all: Vec<String> = std::env::args().collect();
    let uncertainty = !all.iter().any(|a| a == "--fixed-mean");
    let args: Vec<&String> = all.iter().filter(|a| !a.starts_with("--")).collect();
    let Some(path) = args.get(1) else {
        eprintln!("usage: engine-calibrate <snapshot.json> [horizonYears=10] [paths=10000] [--fixed-mean]");
        return std::process::ExitCode::from(2);
    };
    let years = args.get(2).and_then(|a| a.parse().ok()).unwrap_or(10);
    let paths = args.get(3).and_then(|a| a.parse().ok()).unwrap_or(10_000);
    match load(path).and_then(|s| calibrate(&s, years, paths, uncertainty)) {
        Ok(rows) => {
            println!("{}", serde_json::to_string_pretty(&rows).expect("serialisable"));
            std::process::ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            std::process::ExitCode::FAILURE
        }
    }
}

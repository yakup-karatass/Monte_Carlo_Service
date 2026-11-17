//! Run summaries for the CLI (cross-implementation test V11). The browser computes its
//! statistics in TypeScript (`app/src/sim/stats.ts`); this is a native counterpart with
//! the same quantile convention (linear interpolation, NumPy's default).

use serde::Serialize;

use crate::batch::{BatchOutput, Engine, FLAG_GOAL_REACHED, FLAG_RUINED};
use crate::spec::ModelKind;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunSummary {
    pub model: &'static str,
    pub portfolio: String,
    pub paths: usize,
    pub antithetic: bool,
    pub total_contributed: f64,
    pub terminal_mean: f64,
    /// Replay only: the paths are overlapping historical windows (a stress test).
    pub stress_test: bool,
    /// Standard error of the mean (over pair averages when antithetic).
    pub terminal_mean_se: f64,
    pub terminal_sd: f64,
    pub quantiles: Quantiles,
    pub goal_probability: Option<f64>,
    pub loss_probability: f64,
    pub ruin_probability: f64,
    pub max_drawdown_median: f64,
}

#[derive(Debug, Serialize)]
pub struct Quantiles {
    pub p5: f64,
    pub p25: f64,
    pub p50: f64,
    pub p75: f64,
    pub p95: f64,
}

/// Linear-interpolation quantile of sorted data (NumPy `method="linear"`).
pub fn quantile_sorted(sorted: &[f64], q: f64) -> f64 {
    let h = (sorted.len() - 1) as f64 * q;
    let lo = h.floor() as usize;
    let hi = (lo + 1).min(sorted.len() - 1);
    sorted[lo] + (h - lo as f64) * (sorted[hi] - sorted[lo])
}

fn mean_and_sd(xs: &[f64]) -> (f64, f64) {
    let n = xs.len() as f64;
    let mean = xs.iter().sum::<f64>() / n;
    let var = xs.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / (n - 1.0).max(1.0);
    (mean, var.sqrt())
}

/// Runs every batch of one (model, portfolio) in index order and summarises it.
pub fn summarize(engine: &Engine, model: ModelKind, portfolio: usize) -> Result<RunSummary, String> {
    let mut all = BatchOutput::default();
    for b in 0..engine.batch_count_for(model) {
        all.append(engine.run_batch(model, portfolio, b)?);
    }
    let spec = engine.spec();
    let antithetic = engine.antithetic(model);
    let w = &all.terminal_wealth;
    let n = w.len();
    let (terminal_mean, terminal_sd) = mean_and_sd(w);
    let terminal_mean_se = if antithetic {
        let pairs: Vec<f64> = w.as_chunks::<2>().0.iter().map(|[a, b]| 0.5 * (a + b)).collect();
        mean_and_sd(&pairs).1 / (pairs.len() as f64).sqrt()
    } else {
        terminal_sd / (n as f64).sqrt()
    };
    let mut sorted = w.clone();
    sorted.sort_by(f64::total_cmp);
    let mut dd: Vec<f64> = all.max_drawdown.iter().map(|&x| x as f64).collect();
    dd.sort_by(f64::total_cmp);
    let total_contributed = engine.info().total_contributed;
    let share = |pred: &dyn Fn(usize) -> bool| (0..n).filter(|&i| pred(i)).count() as f64 / n as f64;
    Ok(RunSummary {
        model: model.id(),
        portfolio: spec.portfolios[portfolio].id.clone(),
        paths: n,
        antithetic,
        stress_test: model == ModelKind::Replay,
        total_contributed,
        terminal_mean,
        terminal_mean_se,
        terminal_sd,
        quantiles: Quantiles {
            p5: quantile_sorted(&sorted, 0.05),
            p25: quantile_sorted(&sorted, 0.25),
            p50: quantile_sorted(&sorted, 0.50),
            p75: quantile_sorted(&sorted, 0.75),
            p95: quantile_sorted(&sorted, 0.95),
        },
        goal_probability: spec.goal_amount.map(|_| share(&|i| all.flags[i] & FLAG_GOAL_REACHED != 0)),
        loss_probability: share(&|i| w[i] < total_contributed),
        ruin_probability: share(&|i| all.flags[i] & FLAG_RUINED != 0),
        max_drawdown_median: quantile_sorted(&dd, 0.5),
    })
}

#[cfg(test)]
mod tests {
    use super::quantile_sorted;

    #[test]
    fn quantile_interpolates_linearly_like_numpy() {
        let xs = [1.0, 2.0, 3.0, 4.0];
        assert_eq!(quantile_sorted(&xs, 0.0), 1.0);
        assert_eq!(quantile_sorted(&xs, 1.0), 4.0);
        assert!((quantile_sorted(&xs, 0.5) - 2.5).abs() < 1e-15);
        assert!((quantile_sorted(&xs, 0.05) - 1.15).abs() < 1e-12);
    }
}

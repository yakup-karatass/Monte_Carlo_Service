//! The cash-flow plan: initial amount and the monthly contribution schedule.

/// Monthly contributions for months 1..=T. The contribution grows once a year:
/// in year y (0-based, months 12y+1 ..= 12y+12) it is `monthly × (1 + growth)^y`.
/// Negative amounts are withdrawals.
#[derive(Clone, Debug)]
pub struct CashFlowPlan {
    initial: f64,
    contributions: Vec<f64>,
}

impl CashFlowPlan {
    pub fn new(initial: f64, monthly: f64, annual_growth: f64, months: usize) -> Self {
        let contributions = (0..months)
            .map(|i| monthly * libm::pow(1.0 + annual_growth, (i / 12) as f64))
            .collect();
        Self { initial, contributions }
    }

    pub fn initial(&self) -> f64 {
        self.initial
    }

    /// Contribution in month `t` (1-based).
    pub fn contribution(&self, t: usize) -> f64 {
        self.contributions[t - 1]
    }

    pub fn months(&self) -> usize {
        self.contributions.len()
    }

    /// Initial amount plus the (net) sum of all contributions.
    pub fn total_contributed(&self) -> f64 {
        self.initial + self.contributions.iter().sum::<f64>()
    }
}

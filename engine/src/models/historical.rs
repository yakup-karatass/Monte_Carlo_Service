//! Historical monthly growth factors shared by the bootstrap (§3.2) and replay (§3.4) models.

/// Growth factors (1 + r), deflated by the same month's inflation for real returns.
#[derive(Clone, Debug)]
pub struct HistoricalGrowth {
    k: usize,
    months: usize,
    /// Row-major months × k.
    growth: Vec<f64>,
}

impl HistoricalGrowth {
    /// `inflation`: per-month inflation to deflate by (real returns), or `None` for nominal.
    pub fn new(returns: &[Vec<f64>], inflation: Option<&[f64]>) -> Self {
        let months = returns.len();
        let k = returns.first().map_or(0, Vec::len);
        let mut growth = Vec::with_capacity(months * k);
        for (t, row) in returns.iter().enumerate() {
            let deflator = inflation.map_or(1.0, |i| 1.0 + i[t]);
            growth.extend(row.iter().map(|r| (1.0 + r) / deflator));
        }
        Self { k, months, growth }
    }

    pub fn assets(&self) -> usize {
        self.k
    }

    pub fn months(&self) -> usize {
        self.months
    }

    /// The growth factors of month `t` (0-based).
    pub fn month(&self, t: usize) -> &[f64] {
        &self.growth[t * self.k..(t + 1) * self.k]
    }

    /// The (deflated) simple returns of asset `a`, oldest first.
    pub fn asset_returns(&self, a: usize) -> Vec<f64> {
        (0..self.months).map(|t| self.growth[t * self.k + a] - 1.0).collect()
    }
}

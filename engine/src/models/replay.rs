//! Historical sequence replay (methodology §3.4): the plan runs over every overlapping
//! historical window of the horizon's length, months in their real order. Window w uses
//! months w, w+1, …, w+T−1, for w = 0 … M−T. No randomness. The windows overlap, so their
//! outcomes are a stress test, not independent samples.

use super::historical::HistoricalGrowth;

pub struct ReplayModel {
    history: HistoricalGrowth,
    horizon_months: usize,
}

impl ReplayModel {
    pub fn new(history: HistoricalGrowth, horizon_months: usize) -> Self {
        Self { history, horizon_months }
    }

    /// Number of windows: M − T + 1, or 0 when the history is shorter than the horizon.
    pub fn windows(&self) -> usize {
        (self.history.months() + 1).saturating_sub(self.horizon_months)
    }

    pub fn history_months(&self) -> usize {
        self.history.months()
    }

    /// Growth factors of month `t` (1-based) of window `w`.
    pub fn growth(&self, window: usize, t: usize) -> &[f64] {
        self.history.month(window + t - 1)
    }
}

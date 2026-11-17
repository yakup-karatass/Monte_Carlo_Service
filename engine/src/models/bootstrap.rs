//! Stationary bootstrap of whole historical months (Politis & Romano 1994; methodology §3.2).
//! Each path starts at a uniformly random month. Every following month, with probability
//! 1/L a new block starts at a uniformly random month; otherwise the next historical month
//! follows (wrapping around). All assets and inflation of a month move together.

use rand::RngExt;
use rand_core::Rng;

use super::block_length::{stationary_block_length, FALLBACK_BLOCK_LENGTH};
use super::historical::HistoricalGrowth;
use super::MonthlyReturns;

/// How the mean block length was chosen; reported to the UI.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum BlockLengthMethod {
    /// Politis–White (2004) with the Patton–Politis–White (2009) correction, mean over assets.
    Automatic,
    /// Given in the spec.
    Fixed,
    /// The automatic estimate failed; `FALLBACK_BLOCK_LENGTH` used.
    Fallback,
}

pub struct BootstrapModel {
    history: HistoricalGrowth,
    block_length: f64,
    method: BlockLengthMethod,
}

/// Position of a path in history.
pub struct Cursor {
    month: usize,
    started: bool,
}

impl BootstrapModel {
    /// `block_length`: mean block length in months, or `None` for the automatic choice.
    pub fn new(history: HistoricalGrowth, block_length: Option<f64>) -> Self {
        let (block_length, method) = match block_length {
            Some(b) => (b, BlockLengthMethod::Fixed),
            None => Self::automatic_block_length(&history),
        };
        Self { history, block_length, method }
    }

    fn automatic_block_length(history: &HistoricalGrowth) -> (f64, BlockLengthMethod) {
        let estimates: Option<Vec<f64>> =
            (0..history.assets()).map(|a| stationary_block_length(&history.asset_returns(a))).collect();
        match estimates {
            Some(e) if !e.is_empty() => {
                let mean = e.iter().sum::<f64>() / e.len() as f64;
                (mean.max(1.0), BlockLengthMethod::Automatic)
            }
            _ => (FALLBACK_BLOCK_LENGTH.min(history.months() as f64), BlockLengthMethod::Fallback),
        }
    }

    pub fn block_length(&self) -> f64 {
        self.block_length
    }

    pub fn block_length_method(&self) -> BlockLengthMethod {
        self.method
    }
}

impl MonthlyReturns for BootstrapModel {
    type PathState = Cursor;

    fn start_path<R: Rng + ?Sized>(&self, _rng: &mut R) -> Cursor {
        Cursor { month: 0, started: false }
    }

    fn next_month<R: Rng + ?Sized>(&self, rng: &mut R, cursor: &mut Cursor, out: &mut [f64]) {
        let months = self.history.months();
        let new_block = !cursor.started || rng.random::<f64>() < 1.0 / self.block_length;
        cursor.month = if new_block { rng.random_range(0..months) } else { (cursor.month + 1) % months };
        cursor.started = true;
        out[..self.history.assets()].copy_from_slice(self.history.month(cursor.month));
    }
}

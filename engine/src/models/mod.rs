//! Return models. Each produces monthly growth factors (1 + r) per asset.

pub mod block_length;
pub mod bootstrap;
pub mod historical;
pub mod lognormal;
pub mod replay;
pub mod student_t;

use rand_core::Rng;

/// A source of monthly growth factors, one per asset (architectural_design §6.1).
pub trait MonthlyReturns {
    /// Per-path state (e.g. the bootstrap position).
    type PathState;

    fn start_path<R: Rng + ?Sized>(&self, rng: &mut R) -> Self::PathState;

    /// Writes month's growth factors into `out[..k]`.
    fn next_month<R: Rng + ?Sized>(&self, rng: &mut R, state: &mut Self::PathState, out: &mut [f64]);
}

/// A parametric model that can draw antithetic pairs (ADR-009): one shock, two mirrored paths.
pub trait AntitheticPairs {
    /// Per-pair state (the two paths' mirrored mean draws under parameter uncertainty).
    type PairState;

    fn start_pair<R: Rng + ?Sized>(&self, rng: &mut R) -> Self::PairState;

    /// Writes one month's growth factors of the +shock path into `plus` and of the −shock path into `minus`.
    fn next_pair<R: Rng + ?Sized>(&self, rng: &mut R, state: &Self::PairState, plus: &mut [f64], minus: &mut [f64]);
}

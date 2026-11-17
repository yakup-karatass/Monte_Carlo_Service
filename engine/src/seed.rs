//! Deterministic per-batch seeding (ADR-004).
//!
//! Every batch gets its own ChaCha8 generator. Its 32-byte seed is derived from
//! (master seed, model index, portfolio index, batch index) with SplitMix64:
//!
//! ```text
//! h = splitmix64(master_seed)
//! h = splitmix64(h ^ splitmix64(model_index))
//! h = splitmix64(h ^ splitmix64(portfolio_index))
//! h = splitmix64(h ^ splitmix64(batch_index))
//! seed word i (i = 0..3) = splitmix64(h + i * GOLDEN_GAMMA), little-endian bytes
//! ```
//!
//! The result depends only on the key, never on which worker runs the batch or when,
//! so any worker count gives bit-identical output. Changing this function changes
//! every result and requires an ENGINE_VERSION bump (golden vectors, V13).

use rand_chacha::ChaCha8Rng;
use rand_core::SeedableRng;

/// The SplitMix64 increment (2^64 / golden ratio).
pub const GOLDEN_GAMMA: u64 = 0x9E37_79B9_7F4A_7C15;

/// One SplitMix64 step: advance `x` by the golden gamma, then apply the output mix.
pub fn splitmix64(x: u64) -> u64 {
    let mut z = x.wrapping_add(GOLDEN_GAMMA);
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Identifies one batch of one (model, portfolio) pair within a run.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct BatchKey {
    pub master_seed: u64,
    /// Stable model code (`ModelKind::index`), not the position in the request.
    pub model_index: u64,
    pub portfolio_index: u64,
    pub batch_index: u64,
}

/// The 32-byte ChaCha8 seed for a batch.
pub fn batch_seed(key: BatchKey) -> [u8; 32] {
    let mut h = splitmix64(key.master_seed);
    for part in [key.model_index, key.portfolio_index, key.batch_index] {
        h = splitmix64(h ^ splitmix64(part));
    }
    let mut seed = [0u8; 32];
    for (i, chunk) in seed.as_chunks_mut::<8>().0.iter_mut().enumerate() {
        let word = splitmix64(h.wrapping_add((i as u64).wrapping_mul(GOLDEN_GAMMA)));
        chunk.copy_from_slice(&word.to_le_bytes());
    }
    seed
}

/// The generator for a batch.
pub fn rng_for(key: BatchKey) -> ChaCha8Rng {
    ChaCha8Rng::from_seed(batch_seed(key))
}

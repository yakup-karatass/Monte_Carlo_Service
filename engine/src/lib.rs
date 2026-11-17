//! Monte Carlo investment-risk engine. Builds natively (tests, CLI, benchmark) and to
//! WebAssembly (the browser workers). See `engine/README.md` for the EngineSpec format.

pub mod batch;
pub mod convert;
pub mod linalg;
pub mod models;
pub mod plan;
mod runner;
pub mod scenario;
pub mod seed;
pub mod spec;
mod spec_validation;
pub mod summary;

#[cfg(target_arch = "wasm32")]
mod wasm;

/// Engine version (ADR-011). Bump whenever numeric output can change
/// (the V13 golden vectors fail when it must).
pub const ENGINE_VERSION: &str = "0.2.0";

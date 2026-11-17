//! wasm-bindgen exports (ADR-005): the spec crosses the boundary once per worker,
//! then one call per batch returns flat typed arrays.

use wasm_bindgen::prelude::*;

use crate::batch::{BatchOutput, Engine};
use crate::spec::{EngineSpec, ModelKind};
use crate::ENGINE_VERSION;

#[wasm_bindgen]
pub fn engine_version() -> String {
    ENGINE_VERSION.to_string()
}

/// Validation errors as a JSON array of strings; `[]` = valid.
#[wasm_bindgen]
pub fn validate_spec(spec_json: &str) -> String {
    let errors = EngineSpec::parse(spec_json).err().unwrap_or_default();
    serde_json::to_string(&errors).unwrap_or_else(|_| "[\"internal error\"]".into())
}

#[wasm_bindgen]
pub struct WasmEngine {
    engine: Engine,
}

#[wasm_bindgen]
impl WasmEngine {
    #[wasm_bindgen(constructor)]
    pub fn new(spec_json: &str) -> Result<WasmEngine, JsError> {
        Engine::from_json(spec_json)
            .map(|engine| WasmEngine { engine })
            .map_err(|errors| JsError::new(&errors.join("; ")))
    }

    /// `EngineInfo` as JSON.
    pub fn info_json(&self) -> String {
        serde_json::to_string(&self.engine.info()).unwrap_or_default()
    }

    /// `model`: "lognormal" | "bootstrap".
    pub fn run_batch(&self, model: &str, portfolio_index: u32, batch_index: u32) -> Result<WasmBatch, JsError> {
        let kind = ModelKind::from_id(model).map_err(|e| JsError::new(&e))?;
        self.engine
            .run_batch(kind, portfolio_index as usize, batch_index as usize)
            .map(|output| WasmBatch { output })
            .map_err(|e| JsError::new(&e))
    }
}

/// One batch's per-path summaries. The `take_*` methods move each array out once
/// (it arrives in JS as a fresh typed array whose buffer can be transferred).
#[wasm_bindgen]
pub struct WasmBatch {
    output: BatchOutput,
}

#[wasm_bindgen]
impl WasmBatch {
    pub fn path_count(&self) -> u32 {
        self.output.path_count as u32
    }

    pub fn years(&self) -> u32 {
        self.output.years as u32
    }

    pub fn take_yearly_wealth(&mut self) -> Vec<f32> {
        std::mem::take(&mut self.output.yearly_wealth)
    }

    pub fn take_terminal_wealth(&mut self) -> Vec<f64> {
        std::mem::take(&mut self.output.terminal_wealth)
    }

    pub fn take_max_drawdown(&mut self) -> Vec<f32> {
        std::mem::take(&mut self.output.max_drawdown)
    }

    pub fn take_flags(&mut self) -> Vec<u8> {
        std::mem::take(&mut self.output.flags)
    }
}

//! `engine-cli <spec.json>`: runs every (model, portfolio) of an EngineSpec and prints a
//! JSON summary to stdout. Used by the Python cross-implementation test (V11). Every model
//! whose section is in the spec is run (replay only when the history covers the horizon).

use std::process::ExitCode;

use engine::batch::Engine;
use engine::spec::ModelKind;
use engine::summary::summarize;

fn main() -> ExitCode {
    let Some(path) = std::env::args().nth(1) else {
        eprintln!("usage: engine-cli <spec.json>");
        return ExitCode::from(2);
    };
    match run(&path) {
        Ok(json) => {
            println!("{json}");
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

fn run(path: &str) -> Result<String, String> {
    let json = std::fs::read_to_string(path).map_err(|e| format!("cannot read {path}: {e}"))?;
    let engine = Engine::from_json(&json).map_err(|errors| errors.join("\n"))?;
    let spec = engine.spec();
    let models = ModelKind::ALL.into_iter().filter(|&m| engine.has_model(m) && engine.paths_for(m) > 0);
    let mut summaries = Vec::new();
    for model in models {
        for portfolio in 0..spec.portfolios.len() {
            summaries.push(summarize(&engine, model, portfolio)?);
        }
    }
    let out = serde_json::json!({ "info": engine.info(), "summaries": summaries });
    serde_json::to_string_pretty(&out).map_err(|e| e.to_string())
}

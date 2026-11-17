//! `cargo run --release --bin engine-bench [-- --json]`: times 100,000 paths × 30 years × 3 assets
//! (architectural_design §2.1 budget), single-threaded, for every model. Replay runs its
//! 241 windows of the 600-month synthetic history instead of 100,000 paths.
//! With `--json`, prints one JSON object per model (the report's `benchmarks` entries).

use std::time::Instant;

use engine::batch::Engine;
use engine::spec::ModelKind;
use serde_json::json;

const PATHS: u32 = 100_000;
const YEARS: u32 = 30;
const ASSETS: usize = 3;

fn spec() -> serde_json::Value {
    let history: Vec<Vec<f64>> = (0..600)
        .map(|i| {
            let x = i as f64;
            vec![0.04 * (x * 0.7).sin() + 0.006, 0.02 * (x * 1.3).cos() + 0.003, 0.01 * (x * 0.3).sin() + 0.002]
        })
        .collect();
    let parametric = json!({
        "logMean": [0.0055, 0.0025, 0.0015],
        "logVol": [0.045, 0.015, 0.003],
        "correlation": [[1.0, 0.2, 0.0], [0.2, 1.0, 0.3], [0.0, 0.3, 1.0]],
        "antithetic": true
    });
    let mut student_t = parametric.clone();
    student_t["degreesOfFreedom"] = json!(5.0);
    json!({
        "specVersion": "1",
        "assets": ["equity", "bonds", "cash"],
        "lognormal": parametric,
        "studentT": student_t,
        "historical": { "returns": history, "inflation": null, "blockLength": null },
        "realReturns": true,
        "inflationMonthly": 0.002,
        "portfolios": [{ "id": "p", "weights": [0.6, 0.3, 0.1] }],
        "horizonYears": YEARS,
        "initialAmount": 10000.0,
        "monthlyContribution": 500.0,
        "contributionGrowth": 0.02,
        "annualFee": 0.002,
        "rebalancing": "monthly",
        "goalAmount": 400000.0,
        "pathCount": PATHS,
        "batchSize": 1000,
        "seed": "2026"
    })
}

/// Seconds to run every batch of `model`, and the paths run.
fn time_model(engine: &Engine, model: ModelKind) -> (f64, usize) {
    let start = Instant::now();
    let mut checksum = 0.0;
    for b in 0..engine.batch_count_for(model) {
        let out = engine.run_batch(model, 0, b).expect("batch runs");
        checksum += out.terminal_wealth.iter().sum::<f64>();
    }
    assert!(checksum.is_finite());
    (start.elapsed().as_secs_f64(), engine.paths_for(model))
}

fn main() {
    let as_json = std::env::args().any(|a| a == "--json");
    let engine = Engine::from_json(&spec().to_string()).expect("valid spec");
    let environment = format!("native release, single thread, {} {}", std::env::consts::OS, std::env::consts::ARCH);
    if !as_json {
        println!("engine {} ({environment})", engine::ENGINE_VERSION);
    }
    for model in ModelKind::ALL {
        time_model(&engine, model); // warm-up
        let (secs, paths) = time_model(&engine, model);
        if as_json {
            let name = format!("engine {} {} (native)", engine::ENGINE_VERSION, model.id());
            let row = json!({ "name": name, "paths": paths, "years": YEARS, "assets": ASSETS, "ms": secs * 1e3, "environment": environment });
            println!("{row}");
        } else {
            let ns = secs * 1e9 / (paths as f64 * YEARS as f64 * 12.0);
            println!("{}: {paths} paths x {YEARS} years x {ASSETS} assets in {secs:.3} s ({ns:.1} ns per path-month)", model.id());
        }
    }
}

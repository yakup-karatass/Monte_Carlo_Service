# engine: Monte Carlo simulation engine (Rust → WebAssembly)

Implements [architectural_design.md](../docs/architectural_design.md) ADR-002…ADR-009 and [methodology.md](../docs/methodology.md) §2–§4.
`ENGINE_VERSION = "0.2.0"` (`src/lib.rs`, equal to the crate version; a test enforces it). Bump it whenever numeric output can change. The V13 golden vectors fail when you must.

## Commands

All commands run from the project root (Git Bash). Prefix with `export PATH="$HOME/.cargo/bin:$PATH"`.

| What | Command |
|---|---|
| Native tests (V1–V7, V9, V10, V12, V13, Student-t T1/T2/V6t, replay R1 + unit) | `cd engine && cargo test --release` |
| Calibration backtest (methodology §8) | `engine/target/release/engine-calibrate <snapshot.json> [years] [paths]` |
| Whole validation suite → `app/public/validation/report.json` | `bash scripts/validate.sh` |
| Benchmark, 100,000 paths × 30 years × 3 assets | `cd engine && cargo run --release --bin engine-bench` |
| CLI: run a spec, print summary JSON | `engine/target/release/engine-cli <spec.json>` |
| WASM build + archive + wasm golden check | `bash scripts/build-engine.sh` (`engine/build-wasm.sh` forwards to it) |
| WASM build only | `wasm-pack build engine --target web --out-dir ../app/src/engine-pkg` |
| V11 Rust vs NumPy | `cd reference && .venv/Scripts/python -m pytest -q` |
| Browser check (workers + wasm through Vite) | `cd app && npx vite --config ../validation/browser/vite.config.mjs`, then `node validation/browser/run-check.mjs` |

`app/src/engine-pkg/` is generated (gitignored). Run the wasm build before `npm run build` / `npm test` in `app/`.

## Layout

| File | Responsibility |
|---|---|
| `src/spec.rs` | `EngineSpec` types and parsing |
| `src/spec_validation.rs` | range and consistency checks (all errors at once) |
| `src/seed.rs` | per-batch seed mixing, ChaCha8 generator |
| `src/linalg.rs` | Cholesky factor (accepts PSD) |
| `src/convert.rs` | arithmetic annual → monthly log parameters (V12; the app's copy is `app/src/sim/convert.ts`) |
| `src/plan.rs` | contribution schedule and total contributed |
| `src/models/lognormal.rs` | multivariate lognormal, antithetic pairs |
| `src/models/bootstrap.rs` | stationary bootstrap of whole months |
| `src/models/historical.rs` | deflated historical growth factors (bootstrap and replay) |
| `src/models/student_t.rs` | correlated Student-t, χ² sampler (Marsaglia–Tsang, libm) |
| `src/models/replay.rs` | historical sequence replay windows |
| `src/runner.rs` | path loops: independent, antithetic pairs, replay windows |
| `src/models/block_length.rs` | Politis–White block length with the 2009 correction |
| `src/scenario.rs` | the monthly loop for one path |
| `src/batch.rs` | prepared `Engine`, `run_batch`, per-path summaries |
| `src/summary.rs` | run summary for the CLI (V11) |
| `src/wasm.rs` | wasm-bindgen exports |

## EngineSpec (specVersion "1")

JSON, camelCase, unknown fields rejected. All numbers are already **resolved**: the app converts user inputs before building the spec (`app/src/sim/buildSpec.ts`, which mirrors this as `EngineSpec` in `app/src/sim/engineSpec.ts`).

```jsonc
{
  "specVersion": "1",
  "assets": ["equity", "bonds"],            // 1..10 ids; every per-asset array uses this order
  "lognormal": {                            // null if the lognormal model is not run
    "logMean": [0.0048, 0.0020],            // monthly mean of ln(1+r), NOMINAL (methodology §3.1: m)
    "logVol": [0.0403, 0.0150],             // monthly st. dev. of ln(1+r) (σ), 0..1
    "correlation": [[1, 0.2], [0.2, 1]],    // of monthly log returns; symmetric, PSD
    "antithetic": true                      // paths 2j, 2j+1 use z and −z (needs even batchSize and pathCount)
  },
  "studentT": {                             // optional; absent/null if not run
    "logMean": [...], "logVol": [...], "correlation": [...],   // as lognormal
    "degreesOfFreedom": 5,                  // ν, 2 < ν ≤ 1000
    "antithetic": true
  },
  "historical": {                           // null unless the bootstrap or replay is run
    "returns": [[0.012, 0.003], ...],       // [month][asset], monthly NOMINAL simple returns, > −1; ≥ 24 months
    "inflation": [0.002, ...],              // per month, or null
    "blockLength": null                     // mean block length in months; null = automatic
  },
  "realReturns": true,                      // deflate returns to real values
  "inflationMonthly": 0.00165,              // constant monthly inflation (see below)
  "portfolios": [{ "id": "p1", "weights": [0.6, 0.4] }],   // non-negative, sum to 1 (±1e-6)
  "horizonYears": 30,                       // 1..50
  "initialAmount": 10000,                   // ≥ 0
  "monthlyContribution": 300,               // per month; negative = withdrawal
  "contributionGrowth": 0.02,               // yearly growth of the contribution
  "annualFee": 0.002,                       // 0..0.1, charged monthly as f/12
  "rebalancing": "yearly",                  // "none" | "monthly" | "yearly"
  "goalAmount": 150000,                     // or null
  "pathCount": 100000,                      // per (model, portfolio)
  "batchSize": 1000,
  "seed": "12345"                           // master seed, decimal u64 STRING (JSON numbers lose precision)
}
```

**Real returns.** With `realReturns`, the lognormal model subtracts ln(1 + `inflationMonthly`) from every log mean. The bootstrap divides each month's growth by (1 + that month's `historical.inflation`), or by (1 + `inflationMonthly`) when the series is null.

**Contributions.** In year y (0-based) the monthly amount is `monthlyContribution × (1 + contributionGrowth)^y`. Total contributed = initial + net sum of all contributions (withdrawals reduce it).

## Monthly loop (methodology §2)

Per path, for t = 1..12·H: (1) draw growth factors; (2) holdings × growth; (3) holdings × (1 − fee/12); (4) a contribution is split by target weights, and a withdrawal is taken proportionally. If wealth would fall to ≤ 0 the path is **ruined**: wealth stays 0 from then on and max drawdown = 1. (5) Rebalance to target weights (monthly, or when t is a multiple of 12). (6) Track the running peak and max drawdown (starting from the initial amount), and store wealth at each year end.

## Seeding (ADR-004)

`seed.rs`: `h = splitmix64(master)`, then for each of (modelIndex, portfolioIndex, batchIndex) `h = splitmix64(h ^ splitmix64(part))`. The 32-byte ChaCha8 seed is the four words `splitmix64(h + i·0x9E3779B97F4A7C15)`, i = 0..3, little-endian. `modelIndex` is the stable model code (lognormal 0, bootstrap 1, studentT 2, replay 3), not the request position, so adding a model does not change another model's numbers. `portfolioIndex` is the position in `portfolios`. A batch's output depends only on the spec and its key, so results are bit-identical for any worker count or order (V10).

Crates are pinned exactly: `rand =0.10.4`, `rand_core =0.10.1`, `rand_chacha =0.10.0`, `rand_distr =0.6.0`, `libm =0.2.16`, `wasm-bindgen =0.2.130`. Normals come from `rand_distr::StandardNormal` (ziggurat). All `exp`/`ln`/`pow` go through the pure-Rust `libm` crate, and serde_json uses `float_roundtrip`, so **native and wasm builds give identical bits**. This is checked by `validation/wasm_golden.mjs` and `app/src/workers/workerCore.test.ts` against `tests/data/golden_values.json`.

## Models

- **Lognormal** (§3.1): x = m + diag(σ)·L·z, with L the Cholesky factor of the *correlation* matrix (so zero volatilities are valid). Antithetic pairs share one exp per asset: exp(m ± s) = e^m · e^{±s}.
- **Stationary bootstrap** (§3.2, Politis & Romano 1994): a path starts at a uniform random month. Each later month starts a new block at a uniform month with probability 1/L, otherwise it takes the next month (wrapping around). Whole months move together (all assets + inflation).
- **Block length L:** Politis & White (2004) with the Patton, Politis & White (2009) correction (D_SB = 2ĝ(0)²). It is a line-by-line port of `_single_optimal_block` in Python `arch` 9.0.0 and matches arch to 1e-9 on four test series (`block_length.rs` tests). The multivariate L is the **mean of the per-asset estimates** (a choice; arch/PW define it per series). If the estimate is not finite (e.g. a constant series), the fallback `FALLBACK_BLOCK_LENGTH = 12` months is used and reported as `"fallback"`.

- **Student-t** (§3.3): x = m + diag(σ)·L·y·√((ν−2)/s), y standard normal, s ~ χ²(ν) once per month shared by all assets, so Cov(x) = diag(σ)·C·diag(σ) (V6t). χ²(ν) = 2·Gamma(ν/2) by Marsaglia & Tsang (2000) with `libm`, so wasm and native bits agree (V13w). Antithetic pairs use (y, s) and (−y, s). The app fixes ν = 5 (monthly-average data hide tail events; kurtosis estimates at ν ≈ 5 are unstable). Note: E[exp(x)] is infinite for a t shock, so the theoretical mean of wealth does not exist; the simulated mean is finite and close to the lognormal's.
- **Historical replay** (§3.4): window w runs months w … w+T−1 in order, w = 0 … M−T (one path per window, `paths_for(Replay)` = M − T + 1, `batch_count_for`). No randomness. With M < T there are no windows and `run_batch` errors ("shorter than the horizon"); the app skips the model with a warning. Windows overlap, so results are a stress test, not probabilities.

## WASM API (ADR-005)

```ts
engine_version(): string
validate_spec(specJson): string               // JSON array of error strings, "[]" = valid
new WasmEngine(specJson)                      // throws with all validation errors
engine.info_json(): string                    // {engineVersion, specVersion, batchCount, totalContributed, blockLength,
                                              //  blockLengthMethod, replayWindows, historyMonths, degreesOfFreedom}
engine.run_batch(model: "lognormal"|"bootstrap"|"studentT"|"replay", portfolioIndex, batchIndex): WasmBatch
batch.take_yearly_wealth(): Float32Array      // paths × years, row-major, years 1..H
batch.take_terminal_wealth(): Float64Array    // paths
batch.take_max_drawdown(): Float32Array       // paths, 0..1
batch.take_flags(): Uint8Array                // bit 0 goal reached, bit 1 ruined
batch.path_count(), batch.years(), batch.free()
```

Batch b holds paths b·batchSize … min((b+1)·batchSize, pathCount) − 1. Each `take_*` returns a fresh JS-owned typed array, so its buffer can be transferred.

## Measured performance (2026-11-18, this machine, single thread, 100k paths × 30 y × 3 assets)

| Build | Lognormal (antithetic) | Bootstrap | Student-t (antithetic) | Replay (241 windows) |
|---|---|---|---|---|
| Native release (`engine-bench`) | 1.11 s (≈ 31 ns / path-month) | 0.82 s (≈ 23 ns) | 1.74 s (≈ 48 ns) | 1 ms |
| WASM in Node 24 / V8 (`wasm_golden.mjs`) | 2.05 s | 1.11 s | see report | see report |

The browser run through the full app layer (Edge headless, 11 workers, 100k paths × 30 y × 3 assets) took 1.24 s end to end, with the first interim result at 116 ms. Most of that time is main-thread statistics, not the engine.

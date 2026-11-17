# Architectural Design

*Status: accepted design, revised 2026-11-17 after a web check (log in §15). Nothing is implemented yet. Performance figures are estimates until benchmarked.*

Related documents: [product_vision.md](product_vision.md) (what users see), [methodology.md](methodology.md) (the math), [data_sources.md](data_sources.md) (market data), [roadmap.md](roadmap.md) (build order).

---

## 1. Purpose

An in-browser investment risk tool. It runs **at least 100,000 Monte Carlo scenarios in a few seconds** and returns results that are **trustworthy and citable**: every number carries a confidence interval, the model used, the data snapshot, and a reproducible fingerprint.

## 2. Quality goals

| # | Goal | Target | How it is measured |
|---|---|---|---|
| Q1 | Throughput | ≥ 100,000 paths per run | Benchmark suite |
| Q2 | Latency | First result < 1 s, full run in a few seconds on a mid-range laptop | Benchmark on named hardware, tracked in CI |
| Q3 | Correctness | Engine matches closed-form answers within statistical tolerance | Validation suite (see [methodology.md](methodology.md) §6) |
| Q4 | Reproducibility | Same inputs + seed + engine version + data snapshot → bit-identical result, for any worker count | Determinism test |
| Q5 | Trust | Every output has confidence interval, model, data provenance | UI review checklist |
| Q6 | Privacy | User inputs never leave the browser | No network calls carrying inputs; architecture review |
| Q7 | Availability | Works in current Chrome, Edge, Firefox and Safari without special headers | Cross-browser end-to-end tests |
| Q8 | Cost | Near-zero hosting cost | Static hosting only |

### 2.1 Budget estimate (to be replaced by measurements)
- Work: 100,000 paths × 30 years × 12 months = **36 million monthly steps**.
- Assumed native cost: 20–50 ns per step (random draw, correlated shocks for ~5 assets, portfolio update).
- WebAssembly is slower than native code. Reported slowdowns: about 1.0–1.15× on Chromium and 1.4–1.5× on Firefox in an informal Rust matrix benchmark ([dyna3 benchmarks](https://code.studioinfinity.org/glen/dyna3/wiki/Language-benchmarks)), and 1.3–2.4× in standalone runtimes for libsodium ([Denis, 2026](https://00f.net/2026/06/23/webassembly-runtimes-2026/)). Plan for up to **2×**.
- Estimate in the browser: **about 0.7–3.6 s single-threaded**, roughly **0.2–1 s across 4 workers**. The worker pool is therefore needed to meet the goal comfortably, not optional.
- SIMD (`+simd128`) may or may not help; the same 2026 benchmark found it sometimes helped and sometimes hurt. Benchmark before enabling.
- Precision: a probability estimated from 100,000 paths has a 95% confidence half-width of at most 1.96 × √(0.25 / 100,000) ≈ **0.3 percentage points**.

---

## 3. System context

```mermaid
flowchart LR
  User["User (browser)"] -->|loads site| CDN["Static hosting / CDN"]
  CDN -->|"app bundle, .wasm, data snapshots, docs"| User
  User -->|"saves scenarios locally"| IDB["IndexedDB (user's browser)"]
```

There is **no application server**. The CDN only serves static files. All computation and all user data stay in the browser.

## 4. Container view

```mermaid
flowchart TB
  subgraph Browser
    UI["UI layer<br/>React + TypeScript"]
    ORCH["Orchestrator<br/>(main thread)"]
    subgraph Pool["Worker pool (N = hardwareConcurrency − 1, min 1)"]
      W1["Worker 1<br/>WASM engine"]
      W2["Worker 2<br/>WASM engine"]
      WN["Worker N<br/>WASM engine"]
    end
    AGG["Result merger<br/>(main thread)"]
    STORE["Scenario store<br/>IndexedDB"]
  end
  subgraph Static["Static hosting"]
    ASSETS["App bundle + engine.wasm"]
    DATA["Data snapshots<br/>(JSON + manifest)"]
    DOCS["Methodology + validation report"]
  end
  UI -->|"RunRequest"| ORCH
  ORCH -->|"BatchJob (spec + batch range)"| W1 & W2 & WN
  W1 & W2 & WN -->|"BatchResult (transferable buffers)"| AGG
  AGG -->|"progressive RunResult"| UI
  UI <--> STORE
  Static --> Browser
```

---

## 5. Architecture decision records

Each decision is listed with its context, the choice, and its consequences.

### ADR-001: All computation in the browser; static hosting only
- **Context:** Users won't paste financial data into an unknown site; hosting budget is near zero; Monte Carlo is CPU-bound and parallel.
- **Decision:** No backend in the simulation path. The site is static files on a CDN.
- **Consequences:** Strong privacy story and minimal attack surface. Results depend on the user's device speed (mitigated by ADR-007). Any future feature needing a server (accounts, cloud-shared links) must stay out of the simulation path.

### ADR-002: Simulation engine in Rust, compiled to WebAssembly
- **Context:** The inner loop runs tens of millions of times per run. JavaScript performance is less predictable, and garbage collection pauses hurt.
- **Decision:** Write the engine in Rust and expose it via `wasm-bindgen`. The same crate also compiles natively for tests and benchmarks.
- **Consequences:** Predictable speed, no garbage collector, native test runs. Requires Rust skills and a WASM build step. Keep the boundary between JS and WASM small (ADR-005).

### ADR-003: Independent Web Workers, no shared memory
- **Context:** Shared-memory WASM threads need COOP/COEP cross-origin isolation. Sources conflict on browser support, and isolation can break third-party embeds. Monte Carlo paths are independent.
- **Decision:** Each worker is a **module worker** that loads its own engine instance and processes whole batches. Workers return results as transferable `ArrayBuffer`s (moved, not copied). No `SharedArrayBuffer`.
- **Checked:** module workers are supported in Chrome 80+, Firefox 114+ and Safari 15+ ([web-features explorer](https://web-platform-dx.github.io/web-features-explorer/features/js-modules-workers)). Transferring an `ArrayBuffer` moves the memory instead of copying it; the sender's buffer becomes detached (length 0). Typed arrays themselves are not transferable, so put `array.buffer` in the transfer list ([MDN, transferable objects](https://developer.mozilla.org/docs/Web/API/Web_Workers_API/Transferable_objects); [Chrome blog](https://developer.chrome.com/blog/transferable-objects-lightning-fast)). Loading WebAssembly inside a worker was not specifically checked; confirm in the Phase 2 prototype.
- **Consequences:** Works on all modern browsers with no special headers. Small duplicate memory per worker. A worker must not reuse a buffer after sending it. Revisit only if profiling shows the merge step is a bottleneck.

### ADR-004: Deterministic batching with per-batch seeded generators
- **Context:** Results must be identical regardless of worker count or completion order (Q4).
- **Decision:** A run of N paths is divided into fixed batches of B paths (default B = 1,000). Batch *i* uses its own ChaCha8 generator seeded by `hash(masterSeed, i)`. Workers pull batches from a queue. The merger combines batches **in index order**, not arrival order.
- **Checked:** the Rand book describes ChaCha8Rng as fast and portable, says named generators are tested against reference vectors, and says `SmallRng`/`StdRng` opt out of reproducibility. It also says the `rand` project **allows value-breaking changes in minor versions** ([Rand book](https://www.rustmax.net/library/rand-book/print)).
- **Consequences:** Bit-identical results for any worker count. To keep that guarantee over time: **pin exact versions** of `rand`, `rand_chacha` and `rand_distr` in `Cargo.lock`, and keep **golden test vectors** (fixed seed → stored output values) in CI ([methodology.md](methodology.md) validation V13). Any change to those outputs requires an `engineVersion` bump (ADR-011). ChaCha8 is slower than xoshiro; benchmark xoshiro256++ with `jump()` as an alternative and record the choice in the methodology page.

### ADR-005: Narrow JS↔WASM boundary with flat typed arrays
- **Context:** Crossing the boundary per path or per step is expensive.
- **Decision:** One call per batch: `run_batch(spec_bytes, batch_index, batch_size) -> BatchResult`. Inputs are serialized once per run. Outputs are flat `Float32Array` / `Float64Array` / `Uint8Array` buffers.
- **Consequences:** Boundary overhead becomes negligible. The spec format must be versioned (ADR-011).

### ADR-006: Store per-path summaries, not full monthly paths
- **Context:** Full monthly storage would be 100,000 × 360 × 4 bytes ≈ 144 MB.
- **Decision:** The engine simulates monthly but stores per path: yearly wealth (`Float32`), terminal wealth (`Float64`), maximum drawdown (`Float32`), and flags (goal reached, ruined) as a `Uint8`. About 12 MB for 100,000 paths over 30 years.
- **Consequences:** Fan charts are yearly. Monthly detail is available only for a small sample of example paths kept for display (default 200).

### ADR-007: 100,000 paths by default, progressive results
- **Context:** Users should see something within a second; slow devices exist.
- **Decision:** The merger publishes an interim result after the first 10,000 paths and on each further 10% of progress. The UI shows the confidence interval tightening. If a device is slow (measured on the first batches), the UI offers to stop at a lower path count and shows the resulting wider interval.
- **Consequences:** Good perceived speed and a visible demonstration of convergence. Interim results must be clearly labelled as such.

### ADR-008: Several return models, run side by side
- **Context:** No single model is right. Fat tails, sequence risk and estimation error all matter (see [monte_carlo_research.md](monte_carlo_research.md) §6).
- **Decision:** v1 ships two models (historical block bootstrap and parametric lognormal). v2 adds correlated Student-t and historical sequence replay. A **model agreement panel** shows the headline metric under each model.
- **Consequences:** Run time multiplies by the number of models; run models sequentially and show the primary one first. Details in [methodology.md](methodology.md) §3.

### ADR-009: Antithetic variates in v1; quasi-random later, parametric only
- **Context:** Variance reduction lowers error for the same compute. Quasi-random sequences do not combine naively with bootstrap resampling. The check found Rust Sobol crates (`sobol_burley`, `sobol`, `sobol-qmc`); `sobol_burley` is limited to 2^16 points per sequence.
- **Decision:** Antithetic pairs for the parametric models in v1, switched on per metric only where it measurably reduces variance (it does not help non-monotone outputs such as maximum drawdown). Sobol sequences evaluated later for parametric models only.
- **Consequences:** Each antithetic pair counts as two paths, and the confidence interval must be computed over pair averages (see [methodology.md](methodology.md) §4).

### ADR-010: Bundled data only under commercial-friendly licenses, as versioned snapshots
- **Context:** Results must be citable. The license check found that the popular free return datasets are non-commercial (JST), have no stated license (Shiller), or depend on licensed index data (Kenneth French library); Yahoo-derived data is for personal use. No openly licensed multi-country monthly equity total-return series was found. See [data_sources.md](data_sources.md) §2.
- **Decision:** Bundle only series whose saved license allows commercial redistribution (for example FRED public-domain series, World Bank CC BY 4.0 series). Ship them as immutable, versioned JSON snapshots with a manifest recording source, retrieval date, license, attribution and checksum. A result always names its data source.
- **Consequences:** The bundled data will be thin at first (rates, inflation; no broad equity history). The default experience relies on ADR-016, and the bootstrap relies on ADR-015 until open or licensed equity data is found. Updating data means publishing a new snapshot, never editing an old one.

### ADR-011: Reproducibility fingerprint on every result
- **Context:** "Citable" means anyone can regenerate the same number.
- **Decision:** Each result carries `fingerprint = SHA-256(specVersion, canonical inputs, masterSeed, engineVersion, data reference (snapshot ID, upload checksum, or the entered assumptions), pathCount)`. A share link encodes the inputs and seed; opening it reruns the simulation and checks the fingerprint.
- **Consequences:** Engine changes that alter numeric output must bump `engineVersion`. Old engine versions should stay loadable so old links still verify (keep them as versioned `.wasm` files).

### ADR-012: Python reference implementation as a test oracle
- **Context:** A second, independent implementation catches engine bugs.
- **Decision:** A small NumPy implementation of the same models lives in `reference/`. It is not shipped. CI compares Rust and Python outputs statistically (not bit-for-bit; they use different generators).
- **Consequences:** Two implementations to maintain, but they stay small.

### ADR-013: Frontend stack: TypeScript, React, Vite
- **Context:** Common, well-documented, easy to hire for and showcase.
- **Decision:** TypeScript + React + Vite. A charting library chosen after a performance test (render a 100,000-value histogram and a 30-year fan chart smoothly). Web Workers wrapped in a small typed client.
- **Consequences:** Charting library choice is still open (see [open_questions.md](open_questions.md)).

### ADR-014: Educational framing, no advice language
- **Context:** No reliable regulatory text was found; output could be read as investment advice.
- **Decision:** All copy says "under these assumptions", never "you should". Every results page carries an "educational, hypothetical, not advice" notice. See [risks_and_compliance.md](risks_and_compliance.md).
- **Consequences:** Product copy must be reviewed against a wording checklist.

### ADR-015: Bring your own data, processed only in the browser
- **Context:** Users in any market should be able to use historical data for their market (ADR-010 leaves gaps), and redistributing licensed data is not allowed.
- **Decision:** Users can upload a CSV of monthly returns ([data_sources.md](data_sources.md) §8). It is parsed and validated in the browser and never uploaded. Results based on it carry the file name and a checksum.
- **Consequences:** Works for every market without the product redistributing data. Share links can't reproduce a result unless the recipient has the same file; the UI says so. The user is responsible for the license of their own data.

### ADR-016: User-entered assumptions as the default input for parametric models
- **Context:** Parametric models need only expected return, volatility and correlations, which users or published capital market assumptions can supply for any market. Reuse terms for asset managers' published numbers were not found.
- **Decision:** The wizard asks for (or pre-fills from permitted presets) expected annual return and volatility per asset and a correlation matrix. Links point to published capital market assumptions as references; their numbers are not copied in. The engine converts arithmetic annual inputs to monthly log parameters ([methodology.md](methodology.md) §3.1).
- **Consequences:** Every market works from day one. Output quality depends on user inputs, so the wizard needs ranges, warnings for implausible values, and a visible note that results are only as good as the assumptions.

### ADR-017: Market- and currency-agnostic engine
- **Context:** Any market can be first, so no market may be hard-coded.
- **Decision:** The engine knows only assets, returns and one base currency per run. Asset lists, labels and currencies come from data or user input. Foreign-currency assets (with exchange-rate risk) are a later extension, modeled as an extra correlated factor.
- **Consequences:** v1 assumes all returns are already in the user's chosen currency; the assumptions card states this.

---

## 6. Component design

### 6.1 Engine (Rust crate `engine`)

```
engine/
  Cargo.toml
  src/
    lib.rs            wasm-bindgen exports: run_batch, engine_version, validate_spec
    spec.rs           RunSpec parsing and validation (versioned)
    rng.rs            per-batch seeding (ChaCha8), optional xoshiro variant
    models/
      mod.rs          ReturnModel trait
      lognormal.rs    multivariate lognormal with Cholesky correlation
      student_t.rs    correlated Student-t (v2)
      bootstrap.rs    stationary block bootstrap over snapshot data
      replay.rs       historical sequence replay (v2)
    scenario.rs       monthly loop: returns → contributions/withdrawals → fees → inflation → rebalancing
    portfolio.rs      weights, rebalancing rules
    stats.rs          per-batch accumulators (sums, counts, histograms)
    variance.rs       antithetic pairing
  benches/            criterion benchmarks (native)
  tests/              unit + statistical validation tests (native)
```

**Core trait (sketch):**
```rust
pub trait ReturnModel {
    /// Fill `out` with one month of real or nominal returns, one per asset.
    fn next_month(&mut self, rng: &mut impl RngCore, month: u32, out: &mut [f64]);
    /// Reset per-path state (e.g. bootstrap block position).
    fn reset_path(&mut self, rng: &mut impl RngCore);
}
```

**Hot loop rules:** no heap allocation inside the per-step loop; preallocate per batch; keep asset count small (≤ 10 in v1); use `f64` for computation and `f32` only for stored yearly values.

### 6.2 Worker (TypeScript, `app/src/workers/sim.worker.ts`)
- On start: fetch and instantiate `engine.wasm` once; receive the serialized `RunSpec` once per run.
- Loop: request a batch index from the orchestrator, call `run_batch`, post the `BatchResult` with its buffers in the transfer list.
- Supports `cancel` (finish current batch, then stop).

### 6.3 Orchestrator (main thread, `app/src/sim/orchestrator.ts`)
- Validates the `RunRequest`, builds `RunSpec`, picks `masterSeed` (random, or from a share link).
- Creates the worker pool lazily and reuses it across runs.
- Hands out batch indices from a queue (dynamic load balancing).
- Measures throughput on the first batches for ADR-007.

### 6.4 Result merger (main thread, `app/src/sim/merger.ts`)
- Holds slots per batch index; merges contiguous completed batches in index order (ADR-004).
- Computes the user-facing statistics and confidence intervals ([methodology.md](methodology.md) §5).
- Emits interim and final `RunResult`s.

### 6.5 UI layer (`app/src/ui/`)
Pages and components are specified in [product_vision.md](product_vision.md) §5. The UI only consumes `RunResult`; it never touches the engine directly.

### 6.6 Scenario store (`app/src/store/`)
IndexedDB, wrapped in try/catch; the app must work when storage is unavailable (private windows). Stores saved `RunRequest`s and the last fingerprint, never results that cannot be regenerated.

---

## 7. Data contracts

### 7.1 RunRequest (UI → orchestrator)
```ts
interface RunRequest {
  template: "goal" | "compare" | "lumpVsDca" | "drawdown";
  currency: string;                 // display only in v1
  horizonYears: number;             // 1..50
  initialAmount: number;
  monthlyContribution: number;      // negative = withdrawal
  contributionGrowthPct?: number;   // yearly increase
  goalAmount?: number;              // in today's money if inflationAdjusted
  inflationAdjusted: boolean;
  annualFeePct: number;
  rebalancing: "none" | "monthly" | "yearly";
  portfolios: Array<{ id: string; label: string; weights: Record<AssetId, number> }>;
  models: ModelId[];                // e.g. ["bootstrap", "lognormal"]
  pathCount: number;                // default 100_000
  seed?: string;                    // set from share links
  data: DataSource;                 // ADR-010, ADR-015, ADR-016
}

type DataSource =
  | { kind: "snapshot"; snapshotId: string }
  | { kind: "upload"; fileName: string; checksumSha256: string }   // parsed in-browser only
  | { kind: "assumptions"; assets: Array<{
        id: AssetId; label: string;
        expectedAnnualReturn: number;   // arithmetic, e.g. 0.06
        annualVolatility: number;       // e.g. 0.15
        source?: string;                // free text, e.g. a link the user relied on
      }>; correlation: number[][] };
```

### 7.2 BatchResult (worker → merger)
```ts
interface BatchResult {
  batchIndex: number;
  modelId: ModelId;
  portfolioId: string;
  pathCount: number;
  yearlyWealth: Float32Array;   // pathCount × horizonYears
  terminalWealth: Float64Array; // pathCount
  maxDrawdown: Float32Array;    // pathCount, 0..1
  flags: Uint8Array;            // bit 0 goal reached, bit 1 ruined
  examplePaths?: Float32Array;  // first batches only, monthly, for display
}
```

### 7.3 RunResult (merger → UI)
```ts
interface Estimate { value: number; ciLow: number; ciHigh: number; method: string }

interface RunResult {
  status: "interim" | "final";
  pathsDone: number;
  perPortfolio: Record<string, Record<ModelId, {
    goalProbability?: Estimate;
    lossProbability: Estimate;       // ending below total contributed
    terminalQuantiles: Record<"p5" | "p25" | "p50" | "p75" | "p95", Estimate>;
    yearlyBands: Array<{ p5: number; p50: number; p95: number }>;
    maxDrawdownQuantiles: Record<"p50" | "p95", Estimate>;
  }>>;
  modelAgreement: { metric: string; min: number; max: number };
  provenance: {
    engineVersion: string; specVersion: string; data: DataSource;
    seed: string; pathCount: number; fingerprint: string; createdAt: string;
  };
}
```

---

## 8. Run sequence

```mermaid
sequenceDiagram
  participant UI
  participant O as Orchestrator
  participant W as Workers (×N)
  participant M as Merger
  UI->>O: RunRequest
  O->>O: validate, build RunSpec, choose seed
  O->>W: RunSpec (once per run)
  loop until all batches done
    W->>O: request batch index
    O-->>W: batch i
    W->>W: run_batch(i) in WASM
    W->>M: BatchResult i (transferred buffers)
    M->>M: merge contiguous batches in index order
    M-->>UI: interim RunResult (every 10%)
  end
  M-->>UI: final RunResult + fingerprint
```

---

## 9. Repository layout

```
monte_carlo_project/
  README.md, *.md         this documentation set (project root)
  engine/                 Rust crate (ADR-002)
  reference/              Python reference implementation (ADR-012)
  app/                    Vite + React + TypeScript
    src/ui/  src/sim/  src/workers/  src/store/
    public/data/          versioned data snapshots (ADR-010)
    public/engine/        versioned engine .wasm files (ADR-011)
  data-pipeline/          scripts that build snapshots from raw sources
  validation/             validation scenarios + report generator
  .github/workflows/      CI
```

---

## 10. Testing strategy

| Layer | Tests | Runs |
|---|---|---|
| Engine | Unit tests; statistical validation against closed forms ([methodology.md](methodology.md) §6); determinism (1 vs. 8 workers, identical output) | Every commit (native) |
| Cross-implementation | Rust vs. Python reference, compared within confidence intervals | Every commit |
| Performance | Paths/second; time for 100,000 paths at 1/2/4/8 workers; regressions flagged above 10% | Every commit, on fixed CI hardware |
| WASM | Same validation scenarios run inside a headless browser | Every commit |
| Frontend | Component tests; end-to-end wizard → result flow; accessibility checks | Every commit |
| Cross-browser | Chrome, Edge, Firefox, Safari end-to-end | Before release |
| Data | Schema validation, checksum, sanity ranges | When a snapshot is built |
| Release | Build, validate, generate and publish the validation report with the site | On release |

---

## 11. Deployment

- Static hosting (GitHub Pages, Cloudflare Pages or similar), chosen when the repo is set up.
- `engine-<version>.wasm` and `snapshot-<id>.json` are immutable and cached long-term; `index.html` is not cached.
- A strict Content Security Policy; no third-party scripts in v1 (no analytics that could see inputs).
- The validation report is generated in CI and deployed with each release.

## 12. Security and privacy

- No user data leaves the browser; no cookies; no third-party trackers in v1.
- Share links put inputs in the URL **fragment** (`#...`), which browsers do not send to the server. The UI warns that anyone with the link can see those inputs.
- Input validation in both TypeScript and Rust (`validate_spec`); the engine rejects out-of-range values rather than producing nonsense.
- Dependencies pinned; `cargo audit` and `npm audit` in CI.

## 13. Observability

No telemetry in v1 (privacy). A local "diagnostics" panel shows engine version, worker count, paths per second and timings, which also serves the benchmark story.

## 14. Future extensions (out of scope for v1)

- Correlated Student-t and historical replay models (v2).
- Sobol quasi-random sequences for parametric models.
- Small-business capital project template (NPV).
- Optional accounts or server-stored share links, kept out of the simulation path.
- Mobile app as a thin client reusing the same WASM engine.
- Licensed multi-market index data for a bundled bootstrap (once there is revenue).
- Foreign-currency assets with exchange-rate risk (ADR-017).

## 15. Verification log (2026-11-17)

| Claim in the design | Check result | Change |
|---|---|---|
| WASM threads need COOP/COEP; support unclear | Confirmed earlier; still conflicting | ADR-003 unchanged (no shared memory) |
| Module workers work in all major browsers | Confirmed: Chrome 80, Firefox 114, Safari 15 | Noted in ADR-003 |
| Transferable buffers avoid copying | Confirmed; only the `ArrayBuffer` is transferable, and it detaches | Noted in ADR-003 |
| ChaCha8Rng is reproducible | Portable and tested, but `rand` allows value-breaking changes in minor versions | ADR-004: pin versions, golden vectors (V13) |
| Rough speed estimate | WASM 1.0–2.4× slower than native in reported benchmarks | §2.1 budget widened; worker pool required |
| No Rust Sobol crate | Wrong: `sobol_burley`, `sobol`, `sobol-qmc` exist | ADR-009 updated |
| Free market data can be bundled | Mostly wrong for commercial use | ADR-010 revised; ADR-015, ADR-016, ADR-017 added |
| WASM inside workers via wasm-bindgen | Not checked | Confirm in Phase 2 prototype |

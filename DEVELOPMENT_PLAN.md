# Development Plan: Iteration 1 (MVP)

*Started 2026-11-17. Implements [architectural_design.md](architectural_design.md). Shared interfaces: [app/src/contracts/types.ts](app/src/contracts/types.ts).*

## 1. Iteration 1 scope

**In scope**
- Templates: **goal-based plan** and **portfolio comparison** (up to 3 portfolios).
- Models: **lognormal** (with antithetic variates) and **stationary bootstrap** (automatic block length; fixed fallback allowed in iteration 1 if the automatic method is not finished, clearly marked).
- Data sources: **user-entered assumptions**, **bundled snapshot**, **CSV upload**.
- 100,000 paths by default, Web Worker pool, progressive results, deterministic batching (ADR-003, ADR-004, ADR-007).
- Results: goal probability, loss probability, terminal quantiles, CVaR 5%, yearly fan bands, drawdown quantiles, histogram, model agreement, confidence intervals, provenance + fingerprint.
- Saved scenarios in IndexedDB.
- Validation tests V1, V2, V6, V7, V10, V12, V13 (methodology.md §6), plus a Python reference for V11.

**Out of scope for iteration 1:** Student-t, historical replay, sensitivity chart, PDF report, share links, calibration backtest, Sobol, foreign currency. No LICENSE file (decided later by the owner).

## 2. Ownership (who may write where)

| Agent | Owns (writes) | Reads only |
|---|---|---|
| **Backend** (simulation) | `engine/` (Rust crate), `reference/` (Python), `app/src/sim/`, `app/src/workers/`, `app/public/engine/` (built wasm), `validation/` | contracts, data module |
| **Database** (data) | `data-pipeline/`, `app/public/data/`, `app/src/data/`, `app/src/store/` | contracts |
| **Frontend** | everything else in `app/` (scaffold, `package.json`, `vite.config.ts`, `index.html`, `app/src/ui/`, `app/src/main.tsx`, styles, tests) | contracts, sim and data APIs |
| **Orchestrator** | any file, to fix integration problems; this plan's §6 log | everything |
| **CEO reviewer** | `CEO_REVIEW.md` only | everything |

Rules:
- `app/src/contracts/types.ts` is shared. Only the orchestrator changes it; every change is logged in §6.
- Backend and database must **not** edit `app/package.json`. If they need a dependency, they list it in §5 and the frontend/orchestrator adds it. Prefer no runtime dependencies.
- Nobody commits to git. Nobody creates a LICENSE file.

## 3. Integration points

- **Frontend → simulation:** `import { simulation } from "../sim"` where `simulation: SimulationApi`.
- **Frontend → data:** `import { data, scenarioStore } from "../data"` / `"../store"`, implementing `DataApi` and `ScenarioStore`.
- **Simulation → data:** `app/src/sim` calls `DataApi.loadSnapshot` / `getUploadedDataset` to resolve the `DataSource`, then builds the engine spec.
- **Engine build:** `wasm-pack build engine --target web --out-dir ../app/src/engine-pkg` (backend owns `app/src/engine-pkg/`, generated). Workers import the generated JS glue.
- **Data files:** served from `app/public/data/manifest.json` and `app/public/data/snapshot-*.json`, fetched at `/data/...` (respect Vite `base`).

## 4. Conventions

- **Parameter conversion (ADR-016, methodology §3.1, V12):** for arithmetic annual return a and volatility s: σ_A² = ln(1 + s²/(1+a)²); m_A = ln(1+a) − σ_A²/2; monthly m = m_A/12, σ_m² = σ_A²/12. Correlations entered by the user are applied to monthly log returns (approximation; document it).
- **Inflation:** if `inflationAdjusted`, values are real. With snapshot/upload data that has inflation, real return = (1+r)/(1+π) − 1 per month. Otherwise use `inflationAnnual` converted to a monthly rate (1+i)^(1/12) − 1.
- **Monthly loop order:** methodology §2 (returns → growth → fee → contribution → rebalance → track).
- **Engine version:** string constant `ENGINE_VERSION` in the crate, starting at `0.1.0`.
- **Seeds:** `masterSeed` u64; batch seed = SplitMix64 or SHA-based mix of (masterSeed, batchIndex, modelIndex, portfolioIndex); generator `rand_chacha::ChaCha8Rng` with exact pinned versions.
- **Batch size:** 1,000 paths.
- Tests: Rust `cargo test`; TypeScript `vitest` (frontend sets it up); Python `pytest` for `data-pipeline/` and `reference/`.

## 5. Dependency requests

| Requested by | Package | Why | Status |
|---|---|---|---|
| | | | |

## 6. Change and integration log

| Date | Who | Change |
|---|---|---|
| 2026-11-17 | main | Plan and contracts created |
| 2026-11-17 | orchestrator | Contract: added `SnapshotAsset.licenseStatus` / `caveats`, `RunResult.bootstrapBlockLength`; documented `pathsDone`/`pathsTotal` (pathCount × models × portfolios), checksum rule, upload id. Pipeline emits the new fields → snapshot `2026-11-17-1fbb07` (current), `207ebd` superseded. |
| 2026-11-17 | orchestrator | Sim: data caveats of held assets → `RunResult.warnings`; lognormal average-inflation warning; exact binomial quantile ranks for N ≤ 20,000 (methodology §5.3). Accepted backend decisions (n_eff design effect capped at 4N, stable model codes, histogram overflow bin, 20k interim band subsample). See INTEGRATION_REPORT.md for verification and open TODOs. |

---

# Iteration 2 (started 2026-11-18)

Source: [ITERATION_2_BACKLOG.md](ITERATION_2_BACKLOG.md). Contract changes by main: `ModelId` += `"studentT" | "replay"`; `MetricSet.isStressTest`, `MetricSet.windows`; `ValidationReport` / `ValidationCase` types.

## Ownership changes for iteration 2
| Agent | Adds ownership of |
|---|---|
| Backend | `scripts/` (build-engine, validate → writes `app/public/validation/report.json`), `.github/workflows/` (CI) |
| Frontend | npm scripts that call `scripts/` (`build:engine`, `pretest`, `prebuild`, `validate`); Validation page rendering the report |
| Database | data improvements; `app/src/data/` hardening |
| Security | `SECURITY_REVIEW.md`, security tests in `security/` (read-only on other code; findings go to the orchestrator) |
| CEO reviewer | `CEO_REVIEW.md` |
| Orchestrator | everything, to apply security/CEO fixes and integrate; root README "How to run" |

## Iteration 2 log (orchestrator, 2026-11-18)

| Date | Who | Change |
|---|---|---|
| 2026-11-18 | orchestrator | **Contract** (`types.ts`): `RunResult.pathsTotal` documented as pathCount per sampling model + `replayWindows` for replay (summed over portfolios); `RunResult.modelAgreement` documented as excluding stress tests; new optional `RunResult.studentTDegreesOfFreedom` (set when Student-t runs) and `RunResult.replayWindows` (set when replay runs). Sim fills them in `runState.ts`; the assumptions card shows "ν = 5 degrees of freedom" and the replay window count (resolves the ν display TODO). |
| 2026-11-18 | orchestrator | **Accepted backend decisions:** statistics in a stats worker pool (bit-identical to main thread, tested); ν fixed at 5, not estimated; replay as a stress test excluded from model agreement; calibration backtest run on every *current* snapshot (rows concatenated); `scripts/validate.sh` keeps running other suites when one fails. **Accepted database decisions:** month-end snapshot `1df7c2` (1962–2025) as default and long-history `221ae6` (1926–2025), both current via per-lineage superseding. **Changed:** the Student-t warning no longer says the bundled data are monthly averages (they are month-end now). |
| 2026-11-18 | orchestrator | **Security fixes** (SECURITY_REVIEW.md §7): SEC-04 pinned SHA-256 for all raw downloads, HTTPS-first, no HTTPS→HTTP redirects, GitHub raw URLs on commit `87a2284`, `build.py fetch --accept-changed` (HTTPS only); rebuild stays byte-identical. CI hardened (SHA-pinned actions, read-only token, blocking `npm audit`/`cargo audit`, security suites, wasm hash check) + Dependabot. CSP: `worker-src 'self'`, `style-src 'self'`, Trusted Types (`default` policy for same-origin worker URLs only, `src/ui/lib/trustedTypes.ts`). SEC-01: build emits `dist/_headers` (CSP + `frame-ancestors 'none'` and other headers; `app/README.md` "Hosting headers"). SEC-06: `MAX_PATHS` 1,000,000 → 200,000 (= wizard maximum) + 512 MiB memory budget. SEC-07/08/09: message/shape guards in workers, `validateRequest`, `BatchMerger`. SEC-10: `isSafeUrl` https only. SEC-11: `app/public/engine/SHA256SUMS` + `scripts/wasm-hashes.mjs`. New SEC-13: wasm embedded the builder's home path; `build-engine.sh` now remaps paths (rebuilt `engine-0.2.0.wasm` bytes changed, golden vectors identical). |
| 2026-11-18 | orchestrator | **Integration leftovers:** `validation/out/` and `app/.vitest/` in `.gitignore` (the `validation/out/` files committed in `8f6f871` must be removed from the index with `git rm --cached -r validation/out` in the next commit); CSV short-history warning reworded without "is recommended" (test checks the forbidden-phrase list); Validation page states plainly when calibration bands were too narrow (3 of 6 checks, 65–67% inside the 90% band, current snapshot) and marks those rows. |
| 2026-11-18 | orchestrator | **New:** root README "How to run"; `npm run e2e` (`app/e2e/run-e2e.mjs`, production build in headless Edge over CDP, 29 checks); `app/src/security/ci.test.ts`. |

---

# Iteration 3 (started 2026-11-18)

Source: [ITERATION_3_PLAN.md](ITERATION_3_PLAN.md) (gstack CEO review, SCOPE REDUCTION, decisions D1–D9). Contract changes by main: `SimulationApi.runLevers`, `LeverSpec`, `LeverResult`; `RunResult.provenance.parameterUncertainty`; `DataApi.loadPresets`, `PresetSet`.

| Agent | Owns in iteration 3 |
|---|---|
| Backend | CORE-3 calibration (engine/sim parameter uncertainty, calibration pass-line case, report), `runLevers` in `app/src/sim/` |
| Database | D8 presets pipeline → `app/public/data/presets-*.json`; `loadPresets`; default snapshot → 1926–2025 (manifest) |
| Frontend | CORE-2 answer-first results, DEF-1 levers panel, DEF-2 3-step beginner wizard + Advanced, UI for parameter uncertainty |
| Orchestrator | CORE-1 Cloudflare Pages config + DEPLOY guide + README pitch, integration, e2e extension, verification loop |
| 2026-11-18 | main | Owner: presets switch to REAL returns at 10th/50th/90th percentile (PresetSet.basis = "real"); SnapshotManifestEntry.isDefault/presetsFile accepted from database proposal |
| 2026-11-17 | orchestrator | Data integration: `parsePresets` now requires `basis: "real"` and returns the field, preventing nominal presets from entering the beginner flow or being deflated twice. Prepared Cloudflare Pages configuration and deployment guide; root README now has architecture diagram and CI badge placeholder. |
| 2026-11-18 | Claude (review of Codex work) | Verification pass recorded in INTEGRATION_REPORT.md. `wording.test.ts` headline assertion aligned with CORE-2 whole-percent spec; e2e first-contentful-paint race fixed (threshold unchanged); SEC-14 (picomatch advisory) recorded. No contract changes. |
| 2026-11-18 | Claude (launch plan) | LAUNCH_PLAN.md (gstack CEO, HOLD SCOPE). SEC-14 audit gate `scripts/audit-check.mjs` + allowlist; shared static server + `npm run serve`; e2e lever timing; README pitch with fresh 0.3.0 benchmarks; DEPLOY.md marked deferred; CRLF-safe CI test parsing. No contract changes. |
| 2026-11-17 | backend | Implemented historical mean parameter uncertainty wiring from sample length into the engine spec/provenance, and `runLevers` with shared seeds, run ids, stale-run suppression, abort handling and per-change statuses. Engine 0.3.0's uncertainty cases V14/V14b are included in report assembly. |
| 2026-11-17 | frontend | Completed the three-step beginner flow and answer-first results hierarchy: headline, key cards, levers, fan chart and folded details; only one warning appears above the fold, and Results navigation appears after a run. |
| 2026-11-17 | orchestrator | Added focused tests for the 3-step wizard, results ordering/rounding/warning folding, levers and preset basis. Updated E2E for the 221ae6 default, beginner run/levers/mobile headline, dynamic calibration results and live-URL mode. Pipeline audit confirmed the bundled real-return presets are already byte-identical to the generator output. |
| 2026-11-17 | orchestrator | Added `C1`/`C2` calibration report gates: lognormal and Student-t must each land in 85–95% on every current snapshot. Report uses fresh native results without tuning; both parametric gates currently fail (79.1% on 1df7c2 and 97.5% on 221ae6). |
| 2026-11-17 | orchestrator | Added a preset request regression test proving real presets set `inflationAdjusted: true` and `inflationAnnual: 0`; corrected a draft test to validate contribution-growth fields in the Advanced options group. Production build passes. Local E2E attempt stopped at DevTools `Runtime.enable` timeout before page checks. |

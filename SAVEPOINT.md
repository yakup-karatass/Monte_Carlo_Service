# Savepoint — 2026-11-18 (iteration 3 in progress, handed over to Codex)

Paused at the owner's request (Claude usage limit). **Continue with Codex: read [CODEX_HANDOVER.md](CODEX_HANDOVER.md) first.**

## State at pause
- Iteration 2: done, verified, committed (1947854).
- Iteration 3: scope agreed via gstack CEO review (ITERATION_3_PLAN.md, decisions D1–D9, NO UNRESOLVED DECISIONS) plus owner decision on presets (real returns, 10/50/90 percentiles).
- Three builder agents were **stopped mid-work**; their partial work is in this commit:
  - Backend: parameter uncertainty (engine: `engine/tests/validation_uncertainty.rs`, spec/runner/batch changes) and `runLevers` were in progress (last state: a red test for the missing `runLevers` export).
  - Database: presets pipeline DONE for the old method (nominal 25/50/75); was regenerating for real returns 10/50/90 when stopped. 1926–2025 snapshot is default (`isDefault` in manifest).
  - Frontend: answer-first results / levers panel / 3-step wizard partially done (16 UI files changed).
- At pause: `tsc` reports 3 errors (`src/data/presets.ts`, `src/sim/fixtures.testutil.ts`, `src/sim/simulation.ts`); test suites not re-run; some UI tests were known failing mid-rework.

## Codex continuation (2026-11-17)

Iteration 3 implementation has progressed across backend, frontend, data review and orchestration. Current details and command outputs are in [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md) under “Iteration 3 (in progress)”. In brief:

- Typecheck is clean; focused UI/data/levers and report-builder tests pass; Rust tests (47) and clippy pass.
- Production app build passes; focused Vitest runs passed 108 tests total across the main UI/data/levers suite and draft suite.
- Presets are confirmed real, byte-identical to the pipeline output, and selected as default from snapshot 221ae6.
- The honest calibration gates currently fail: parametric coverage is 79.1% on 1df7c2 and 97.5% on 221ae6, below and above the 85–95% target respectively. The regenerated report shows **19 passed, 3 failed, 10 skipped**.
- Browser WASM remains at 0.2.0 while the Rust engine is 0.3.0. Rebuilding needs wasm-bindgen, whose install/download was denied by the managed environment; rebuild before running the browser build/e2e.
- The local E2E harness was attempted but timed out at DevTools `Runtime.enable` before app checks started; diagnose this after the WASM rebuild.
- Full `npx.cmd vitest run` was also executed: **498 passed, 13 failed, 1 skipped** across 35 files. Twelve failures stem from the stale 0.2.0 browser WASM rejecting `meanEstimationMonths` or failing the expected 0.3.0 version check. The remaining failure is a legacy wording test expecting `41.2%`; iteration-3 headline copy deliberately rounds to whole percentages (`41%`), as documented in `wording.ts`.
- Cloudflare Pages configuration and deployment guide are ready. There is no GitHub remote or deployed site; SEC-01 remains open.

Next: rebuild matching WASM in an environment with wasm-bindgen available, complete the full validation and e2e suites, then the owner can create the GitHub/Cloudflare project and verify live headers. Do not commit unless the owner asks.

---

## Previous savepoint (kept for history)

# Savepoint — 2026-11-18 (after the iteration-2 orchestrator pass)

Resume here.

## State
- **Iteration 1:** done and verified (INTEGRATION_REPORT.md, first part).
- **Iteration 2:** done and verified, **not committed** (last commit `8f6f871`). See INTEGRATION_REPORT.md "Iteration 2".
  - Builders finished: backend (Student-t, replay, validation cases, `scripts/validate.sh`, stats worker pool, CI
    workflow), frontend (landing fix, beginner explanations, 4-model UI, Validation page, npm scripts), database
    (month-end snapshots `1df7c2` and long-history `221ae6`, hardening), security review (SECURITY_REVIEW.md).
  - Orchestrator: fixed SEC-01…SEC-11 (SEC-12 accepted; new SEC-13 fixed for new builds), hardened CI, contract
    fields `studentTDegreesOfFreedom` / `replayWindows`, honest calibration finding on the Validation page, root
    README "How to run", full-app e2e test (`cd app && npm run e2e`, 29/29).
  - Fresh verification: cargo 38 pass, clippy clean, validate.sh 28/0/0, reference pytest 11, data-pipeline 66,
    security pytest 46, vitest 454 pass (0 known gaps), build OK, npm audit 0, e2e 29/29.
- **CEO review:** CEO_REVIEW.md (freeze at 4 models, publish CI + site, answer-first results page, sensitivity
  "levers"). Not implemented: iteration-3 scope, to discuss with the owner first.

## Next steps
1. Discuss CEO_REVIEW.md with the owner and decide iteration 3 priorities.
2. Commit iteration 2 (include `git rm --cached -r validation/out`, now gitignored). Decide whether to keep
   `app/public/engine/engine-0.1.0.wasm`, which embeds the builder's home path (SECURITY_REVIEW SEC-13).
3. Add a remote, let CI run once, fix anything Linux-specific; then choose a host and check the security headers
   live (SEC-01; GitHub Pages needs a CDN for headers).
4. Open risk to decide on: calibration shows 65–67% coverage of the 90% band on the default snapshot.

## How to run
See README.md "How to run". Quick start (Git Bash):
`export PATH="$HOME/.cargo/bin:$PATH"; bash scripts/build-engine.sh; cd app && npm run dev`

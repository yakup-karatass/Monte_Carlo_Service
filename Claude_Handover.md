# Claude handover — 2026-11-17

Read CODEX_HANDOVER.md, SAVEPOINT.md, ITERATION_3_PLAN.md and the iteration 3 section of INTEGRATION_REPORT.md. Follow the owner's AGENTS.md instructions, including no commits unless requested, no test tuning, four return models, and no advice language. Some older savepoint and report entries predate the WASM rebuild below.

## Current state and remaining work

- **WASM fixed:** The owner installed MSYS2 UCRT64 tools. Codex built wasm-bindgen-cli 0.2.130 locally and rebuilt browser WASM 0.3.0. All four WASM golden vectors and archived hash checks passed. The locally built CLI was removed after use; rebuilding again requires the matching CLI. The generated app/src/engine-pkg is ignored; rebuild it for a fresh checkout using the project build script.
- **One test failure:** Full Vitest reports 510 passed, 1 failed, 1 skipped. `app/src/ui/__tests__/wording.test.ts` expects a 41.2% headline; the approved iteration 3 design specifies a whole-percent headline, and the component test checks that behavior (41%). Resolve the conflicting legacy assertion in accordance with the owner's no-test-tuning rule; retain its other wording and interval checks.
- **Calibration unresolved:** Observed coverage of nominal 90% bands is 79.1% on snapshot 1df7c2 and 97.5% on 221ae6, outside the approved 85–95% gate. Short history has 2 outcomes below and 7 above the band across 43 windows; long history has 0 below and 2 above across 79 windows. The ten-year windows overlap heavily. For the same 1973 start, annualized equity log volatility was 13.5% with the short history versus 20.7% with the long history. Investigate the misses, estimation history, implementation and model assumptions; no defensible correction is established. Do not tune the model or gate to those observations. Preserve D7 and the four-model limit. Some report text calls bands too narrow or wide; consider describing observed coverage without implying a proven model defect.
- **Validation report:** The existing report predates the successful WASM rebuild and still records V13w as failed. Regenerate the full report and rerun validation in a complete environment. Python was unavailable in the previous environment.
- **E2E:** The local browser harness timed out at DevTools `Runtime.enable` before page checks. Diagnose and rerun, including against the live deployment when available.
- **Publishing:** There is no Git remote or deployed site. Cloudflare deployment and live security-header verification remain outstanding (SEC-01).

Native Rust tests and clippy passed, as did TypeScript typecheck, production build, focused UI/data/levers tests, and report-builder tests. Consult SAVEPOINT.md and INTEGRATION_REPORT.md for earlier verification details and known limitations.

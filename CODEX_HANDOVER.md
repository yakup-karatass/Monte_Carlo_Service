# Handover to Codex — RiskLens iteration 3

*Written 2026-11-18 by Claude Code at the end of its session. The owner continues the project with Codex. Read this file fully before changing anything.*

## 1. What the project is
RiskLens: an in-browser Monte Carlo investment-risk tool. A user describes an investment plan; the app runs 100,000 simulated futures in about a second and shows the chance of reaching a goal, bad cases, and how reliable the answer is. Static site, no server.

- **Engine:** Rust compiled to WebAssembly (`engine/`), run in module Web Workers (`app/src/workers/`), orchestrated by the TypeScript sim layer (`app/src/sim/`). Deterministic per-batch seeding: bit-identical results for any worker count.
- **Models (frozen at four, owner decision):** lognormal, Student-t, stationary bootstrap, historical replay (stress test).
- **Data:** bundled monthly snapshots in `app/public/data/` built by `data-pipeline/` (Python). Equity data is development-only licensed (owner accepts this; licensing decided later).
- **UI:** React + TypeScript + Vite (`app/src/ui/`), hand-written SVG charts.
- **Proof:** validation suite → `app/public/validation/report.json` (shown on the Validation page), Python reference implementation (`reference/`), security tests (`app/src/security/`, `security/`), e2e test (`app/e2e/run-e2e.mjs`), CI (`.github/workflows/ci.yml`).

**Owner's goal:** after iteration 3, announce on LinkedIn and add to the CV, to impress engineers, product managers and CEOs. Pitch: "a serious Monte Carlo engine that a non-expert can use in three steps." It is NOT a beginner project; "beginner" refers only to the website's users.

## 2. Read these, in this order
1. `SAVEPOINT.md` — exact state at pause.
2. `ITERATION_3_PLAN.md` — agreed scope, decisions D1–D9, implementation requirements, review report. **Do not re-open these decisions.**
3. `app/src/contracts/types.ts` — shared interfaces (source of truth between UI, sim and data).
4. `DEVELOPMENT_PLAN.md` — ownership, conventions, change log (append to its iteration 3 log).
5. `methodology.md`, `architectural_design.md` (ADRs), `SECURITY_REVIEW.md`, `INTEGRATION_REPORT.md`, `CEO_REVIEW.md` as needed.

## 3. Owner decisions you must respect
- Models frozen at four. No regime-switching/GARCH.
- **No LICENSE file** and no licensing decisions until the system proves useful.
- Free/open data sources are fine for development; record each source's license truthfully.
- Commit author: the owner keeps their real name/email. Commit only when the owner asks ("savepoint" = commit).
- Wording rules (`risks_and_compliance.md` §3): never "you should / we recommend / best / guaranteed"; always "under these assumptions"; educational disclaimer. Tests in `app/src/ui/__tests__/wording.test.ts` enforce this.
- Share links: deferred (`TODOS.md`).
- Do not send repository content to external services without the owner's approval.

## 4. Iteration 3 scope (all approved)
| ID | Item | Status at pause | Done when |
|---|---|---|---|
| CORE-3 | **Calibration fix (D7):** default snapshot = 1926–2025 (done: `isDefault` in manifest); **parameter uncertainty**: lognormal/Student-t estimated from data re-draw each path's mean return from its estimation error (N(m̂, Σ̂/T) or documented equivalent), deterministic per seed; set `provenance.parameterUncertainty`; bump ENGINE_VERSION (minor); update golden vectors deliberately | engine work in progress (`engine/tests/validation_uncertainty.rs`) | Validation report case passes only if 90% bands cover **85–95%** of historical outcomes on **both** snapshots (1df7c2 and 221ae6) per parametric model. **If not met, report the real numbers as fail — never tune the test to pass.** methodology.md §3/§7/§8 updated |
| DEF-1 | **Levers "what changes the answer" (D4):** `simulation.runLevers` per contract: reuse `run()` at 10,000 paths, same seed as base run (common random numbers), runId per call, drop stale results, abort cancels all, per-lever failed/skipped with reason, baseline included | red test, not implemented | Unit tests incl. stale-result race and abort; UI panel with plain sentences ("Put €100 more each month: 62% → 71%"), pending/failed states; timing measured |
| DEF-2 | **Beginner path (D5, D8 + owner):** 3 steps (plan → what you invest in with cautious/middle/hopeful → review & run); all expert options folded into "Advanced"; models auto-chosen. **Presets = REAL (inflation-adjusted) returns at 10th/50th/90th percentile of 20-year windows of snapshot 221ae6** (`PresetSet.basis: "real"`). A RunRequest from presets sets `inflationAdjusted: true` and `inflationAnnual: 0` | pipeline exists for the OLD method (nominal 25/50/75, `data-pipeline/mcdata/presets.py`); must be regenerated; UI partial | Presets file regenerated + checksum; `loadPresets` validates `basis`; UI says "in today's money" with method + disclosure; test that preset RunRequests never deflate twice |
| CORE-2 | **Answer-first results:** headline (whole %) + 100 dots → 3 cards (typical, bad case, chance of loss) → levers → fan chart → "Show details" (histogram, drawdown, compare, model agreement, collapsed data notes, assumptions card). Max one warning above the fold; disclaimer top + footer only; answer visible on first screen at 390 px and 1280 px; loading/empty/error/partial states; hide Results nav before a run | partial (16 UI files changed) | Component tests for order, rounding, one-warning rule |
| CORE-1 | **Publishing (D9): Cloudflare Pages** using the existing `dist/_headers` (closes SEC-01). Prepare config + `DEPLOY.md` step-by-step (owner creates GitHub repo + Cloudflare account and pushes); README pitch with benchmark numbers and architecture diagram; post-deploy e2e run against the live URL | not started | Guide and config ready; e2e supports a URL argument |

Also: extend `app/e2e/run-e2e.mjs` for the 3-step flow and levers (it currently expects snapshot "2026-11-17-1df7c2"; default is now 221ae6). After build: owner may run gstack `/plan-design-review` then `/design-review` on the live site.

## 5. Known current errors (at pause)
`cd app && npx tsc --noEmit -p tsconfig.json` → 3 errors:
- `src/sim/simulation.ts`: `runLevers` missing from `SimulationApi` implementation (DEF-1).
- `src/sim/fixtures.testutil.ts`: test fixture data API lacks `loadPresets`.
- `src/data/presets.ts`: does not yet handle the new required `PresetSet.basis` field.
Also `app/src/ui/mocks/simulation.ts` / `mocks/data.ts` need `runLevers` / `loadPresets`. Some UI tests (`components.test.tsx`, `draft.test.ts`, `iteration2.test.tsx`) were failing mid-rework.

## 6. How to run (Windows, Git Bash)
```bash
export PATH="$HOME/.cargo/bin:$PATH"          # Rust 1.100 (GNU host), wasm32 target, wasm-pack 0.15.1
bash scripts/build-engine.sh                  # engine -> app/src/engine-pkg (+ archived wasm + SHA256SUMS)
cd app && npm run typecheck && npm test && npm run build && npm run e2e   # e2e needs Edge/Chrome
cd engine && cargo test --release && cargo clippy --all-targets -- -D warnings
cd data-pipeline && python -m pytest -q        # build presets: python build.py presets
cd reference && .venv/Scripts/python -m pytest -q
python -m pytest -q security/test_pipeline_security.py
bash scripts/validate.sh                       # regenerates app/public/validation/report.json
node scripts/wasm-hashes.mjs check
```
Full details: root `README.md` "How to run".

## 7. Definition of done for iteration 3
All of the following, with real outputs recorded in a new "Iteration 3" section of `INTEGRATION_REPORT.md`:
- typecheck 0 errors; vitest, cargo test, clippy `-D warnings`, all pytest suites, wasm hash check, `npm audit --audit-level=high` pass.
- `scripts/validate.sh` report regenerated; calibration case shows the honest pass/fail vs the 85–95% line.
- e2e passes (beginner 3-step flow, levers, answer-first page, Validation page, no CSP/console errors, framing blocked).
- `SECURITY_REVIEW.md` statuses updated (SEC-01 closed only once deployed with headers).
- `DEVELOPMENT_PLAN.md` log, `SAVEPOINT.md` and README updated. Then ask the owner before committing.

## 8. Working style that worked
- Code against `types.ts`; change it only deliberately and log the change.
- Test first for engine/sim/data changes; never weaken a test to make it pass.
- Verify with fresh runs before claiming anything is done; report failures with output.

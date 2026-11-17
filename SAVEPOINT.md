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

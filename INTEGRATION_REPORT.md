# Integration Report: Iteration 1

*Orchestrator, 2026-11-17. I started from a clean state: `app/src/engine-pkg/` and `app/dist/` were deleted and rebuilt. The run was cut short on request: one full pass, then fixes, then one re-run.*

## Verification (real results)

| Command | First pass | After fixes |
|---|---|---|
| `cd engine && cargo test --release` | 24 passed (3 + 10 + 11) | 24 passed |
| `cargo clippy --all-targets` | exit 0, 3 style warnings (`chunks_exact` → `as_chunks`), not fixed | not re-run |
| `bash engine/build-wasm.sh` (+ `wasm_golden.mjs`) | 2/2 golden PASS, bit-identical; wasm 100k×30y×3: lognormal 2.02 s, bootstrap 1.12 s | 2/2 PASS |
| data-pipeline `pytest` | 41 passed | 45 passed |
| reference `pytest` (V11) | 4 passed in 28 s (needs `cargo` on PATH, or 3 errors) | not re-run (engine unchanged) |
| `npm run typecheck` | 0 errors | 0 errors |
| `npm test` | 23 files / 196 tests passed | 23 files / 205 tests passed |
| `npm run build` | OK, CSP present in `dist/index.html` | OK |
| `node validation/browser/run-check.mjs` (headless Edge, sim layer) | 100k paths in 1,211 ms with 11 workers, first interim at 118 ms, results identical for 1 and 11 workers; snapshot with both models in 2,350 ms | not re-run |
| Full-app end-to-end in a browser | **not run**: no script for it exists on disk | n/a |

## Findings and fixes

| # | Severity | Where | Issue | Status |
|---|---|---|---|---|
| 1 | High | pipeline, contract, sim | The monthly-average smoothing caveat and the development-only license were never shown in the UI; they were only in the `transform` text. | **Fixed:** new contract fields `SnapshotAsset.licenseStatus` and `caveats`. The pipeline emits them, `parseSnapshot` validates them, and `buildSpec` turns the caveats of every held asset into `RunResult.warnings`, which the results page shows. A new snapshot was built, `2026-11-17-1fbb07` (same returns); the old one, `207ebd`, is kept as superseded. |
| 2 | Medium | `sim/stats.ts` | Quantile intervals used the normal approximation even at small interim N (methodology §5.3 asks for exact binomial ranks). | **Fixed:** exact binomial ranks for N ≤ 20,000. Under antithetic sampling it credits no variance reduction, which is conservative. Tests added, including the n = 20 textbook result (x(6), x(15)). |
| 3 | Low | contract, sim | No structured bootstrap block length. | **Fixed:** `RunResult.bootstrapBlockLength {months, method}`. |
| 4 | Low | `sim/buildSpec.ts` | The backend report says lognormal runs on snapshot data warn that they use the geometric-mean inflation rate. No such warning existed. | **Fixed:** warning added. |
| 5 | Info | contract | `pathsTotal` was ambiguous, and the checksum rule and upload id were not documented. | **Fixed:** documented in `types.ts`. |
| 6 | Info | `ui/services.ts` | The backend report said the app uses mocks. | Checked: the app uses the real modules. The frontend report is correct. |
| 7 | Info | worker fetch vs `base: "./"` | Possible wrong URLs if data were fetched from inside a worker. | Checked: no problem. Data is fetched only on the main thread, and workers receive the spec. |
| 8 | Info | fingerprint (ADR-011) | Must include the data reference. | Checked: it includes the snapshot id (content-hashed), the upload checksum or the assumptions. |

## Left for iteration 2 (not done)

- **Build is not self-contained yet.** Add `build:engine` plus `pretest`/`prebuild`/`pretypecheck` npm scripts, and a root README "How to run". Until then, run `bash engine/build-wasm.sh` before using `app/`.
- **License status is not displayed yet.** `AssumptionsCard` and the AssetsStep "Sources and licenses" panel should render `licenseStatus` as a badge and list the caveats. Today the caveats reach users only through the results warnings.
- `AssumptionsCard` should show `bootstrapBlockLength`.
- `ui/mocks/data.ts` uses asset id `us_gov_10y`; the real snapshot uses `us_treasury_10y`.
- `ui/__tests__/draft.test.ts` validates against the mock `validateRequest`, not the real `sim/validate`.
- Reword the CSV warning "…is recommended for the bootstrap" in `data/csv.ts`.
- Fix the 3 clippy notes.
- Write a full-app browser end-to-end script.
- `examplePaths` contains antithetic mirror pairs.
- Statistics run on the main thread (about 370 ms for the final result).

## Top risks

1. **Bundled data understates risk.** Smoothed monthly averages give equity volatility of about 12% against about 15%, and the lognormal parameters are estimated from that data. The equity series is also not licensed for a commercial release.
2. **A fresh clone breaks** unless the engine is built first.
3. **No automated full-app end-to-end test.**

---

# Integration Report: Iteration 2

*Orchestrator, 2026-11-18. Builder results were re-run, not trusted. All work is uncommitted on top of `8f6f871`.*

## Verification (real results, fresh run after all fixes)

| Command | Result |
|---|---|
| `cd engine && cargo test --release` (inside `scripts/validate.sh`) | 38 passed, 0 failed (3 + 10 + 11 + 11 + 3) |
| `cargo clippy --all-targets -- -D warnings` (after `touch src/lib.rs`) | exit 0, no warnings |
| `bash scripts/build-engine.sh` (inside `validate.sh`) + `wasm_golden.mjs` | golden vectors PASS for all 4 models; wasm 100k×30y×3: lognormal 1.9 s, bootstrap 1.1 s, Student-t 3.1 s |
| `bash scripts/validate.sh` | exit 0; report **28 passed, 0 failed, 0 skipped**, engine 0.2.0 → `app/public/validation/report.json` |
| reference `pytest` (V11, all models, via validate.sh) | 11 passed (72 s) |
| `cd data-pipeline && python -m pytest -q` | 66 passed |
| `python -m pytest -q security/test_pipeline_security.py` | 46 passed, 0 xfail (was 27 + 2 xfail) |
| `npm run typecheck` | exit 0 |
| `npm test` (all vitest) | 32 files passed, 1 skipped; **454 tests passed**, 1 skipped, 0 expected-fail (was 9 `KNOWN GAP`) |
| `npx vitest run src/security` | 6 files, 130 passed |
| `npm run build` | OK; `dist/index.html` carries the tightened CSP, `dist/_headers` emitted; dist CSP tests 26/26 |
| `npm audit --audit-level=high` / `npm audit signatures` | 0 vulnerabilities / signatures verified |
| `node scripts/wasm-hashes.mjs check` | 2 archived binaries match `SHA256SUMS` (also after the validate.sh rebuild: the build is reproducible locally) |
| `node --test scripts/build-report.test.mjs` | 2 passed |
| **`npm run e2e`** (production build, headless Edge, `_headers` applied) | **29/29 checks passed**, exit 0 (details below) |
| Data rebuild from `raw/` after the SEC-04 change | `1df7c2`, `221ae6`, `1fbb07` byte-identical |
| GitHub Actions `ci.yml` | **not run**: the repo has no remote. Statically checked by `ci.test.ts`; action SHAs resolved from the official tags |
| `cargo audit` | **not run locally** (windows-gnu toolchain lacks `dlltool`); runs in CI on Linux |

**End-to-end test** (`app/e2e/run-e2e.mjs`): landing first contentful paint 224 ms and the fan graphic is complete
right after load; the wizard runs once per model (lognormal, Student-t, bootstrap, replay) on snapshot `1df7c2`
with 10,000 paths, and each results page shows a headline, the line key and "What am I looking at?" guide, the
disclaimer, and the model's own assumption (ν = 5; 585 replay windows of 15 years; block length 15.5 months);
a saved scenario is still listed after a reload; the Validation page shows "28 passed / 0 failed", the V7
convergence chart, and the calibration table with "67% (band too narrow)" plus the plain-language finding; 0
console errors, 0 uncaught exceptions, 0 CSP or Trusted Types violations; a deliberate `innerHTML` string and a
foreign worker URL are blocked (enforcement works); a page on another origin cannot frame the app (with
`E2E_NO_HEADERS=1` this check fails, as it should).

## Fixes in this pass

See DEVELOPMENT_PLAN.md "Iteration 2 log" for the full list. In short: SEC-01…SEC-11 (SEC-12 accepted), new
SEC-13 (wasm embedded the builder's home path); contract fields `studentTDegreesOfFreedom` and `replayWindows`
with the ν display; `pathsTotal` and `modelAgreement` documented; neutral CSV wording; honest calibration
finding on the Validation page; `validation/out/` gitignored; root README "How to run"; e2e script.

## Security findings status

| ID | Severity | Status |
|---|---|---|
| SEC-04 | Medium | Fixed: pinned hashes, HTTPS-first, no downgrade redirects, GitHub raw pinned to a commit |
| CI hardening | — | Done in `ci.yml` (not yet run on GitHub) |
| SEC-01 | Low | Fixed in `dist/_headers`; **open until a host is chosen** and the headers are checked live |
| SEC-02 | Low | Fixed: no `'unsafe-inline'` in `style-src` |
| SEC-03 | Low | Fixed: `worker-src 'self'` |
| SEC-05 | Low | Fixed: Trusted Types with a single, narrow `default` policy |
| SEC-06 | Low | Fixed: 200k path cap + 512 MiB memory budget |
| SEC-07 / 08 / 09 | Low / Low / Info | Fixed: shape guards, no throws, no wedged queue |
| SEC-10 | Info | Fixed: https-only URLs |
| SEC-11 | Info | Fixed: hash manifest + CI check (CODEOWNERS pending a remote) |
| SEC-12 | Info | Accepted (public source maps) |
| SEC-13 (new) | Info | Fixed for new builds; `engine-0.1.0.wasm` (committed) still contains the user path, owner to decide |

## Remaining risks

1. **Calibration says the bands are too narrow on the default data:** on the 1962–2025 snapshot only 65–67% of
   real 10-year outcomes fell inside the 90% band (92–95% on the 1926–2025 snapshot). The bands cover simulation
   error only. The app now says so, but the CEO review's question of how to present uncertainty stays open.
2. **CI has never run** (no remote). The first push may surface Linux-only problems (e.g. `cargo install` time,
   cross-OS wasm hash differences, which are reported as a warning only).
3. **Security headers depend on the host** (SEC-01): GitHub Pages cannot send them without a CDN.
4. **Bundled equity data is development-only** (Ken French / CRSP, no open license).
5. **Data refresh needs a human:** pinned hashes mean every FRED/French update must be reviewed and re-pinned;
   the French file is HTTP-only.
6. The `validation/out/` files committed in `8f6f871` are still in the index until the next commit removes them.

---

# Integration Report: Iteration 3 (in progress)

*Codex, 2026-11-17. Interim integration record; publication and a rebuilt browser WASM package remain pending.*

## Implementation status

| Scope | Current state |
|---|---|
| CORE-3 calibration | Engine 0.3.0 draws per-path log-mean uncertainty for historical lognormal and Student-t runs. The report now includes V14/V14b and calibration gates C1/C2. C1/C2 honestly fail: each parametric model covers 79.1% on snapshot 1df7c2 and 97.5% on snapshot 221ae6, outside the 85–95% band on both. The bootstrap reference is 65.1% and 92.4%. |
| DEF-1 levers | `runLevers` and the results panel are integrated. It runs a 10,000-path baseline and up/down variants, uses the resolved base-run seed, identifies each call, suppresses stale updates, forwards cancellation and reports per-variant outcomes. |
| DEF-2 beginner path | Three-step flow is in place, with cautious/middle/hopeful real-return presets and expert controls folded under Advanced. Bundled presets already match the real 10/50/90 generator output for the 221ae6 default; browser parsing now requires `basis: "real"`. |
| CORE-2 answer-first results | Headline and three key cards precede levers and the fan chart; lower detail starts folded. At most one warning is above the fold. Results navigation appears after a run. |
| CORE-1 publishing | `app/wrangler.jsonc`, `DEPLOY.md`, README architecture diagram, CI badge placeholder and measured baseline benchmarks are prepared. No GitHub remote or Cloudflare site exists yet, so SEC-01 remains open and no live deployment/e2e has been run. |

## Verification recorded

| Check | Result |
|---|---|
| `npm.cmd run typecheck` | Pass, 0 errors (including both UI and worker programs). |
| Focused Vitest: presets, levers, components and iteration-2 UI | 90/90 passed together. The draft suite then passed 18/18, including the preset no-double-deflation case. |
| `node --test scripts/build-report.test.mjs` | 5 passed. |
| `cargo test --release` | 47 passed, including the parameter-uncertainty cases V14/V14b. |
| `cargo clippy --all-targets -- -D warnings` | Pass, no warnings. |
| `app/src/data/presets.test.ts` | 51 passed; the data agent also verified that the bundled file is byte-identical to pipeline output. |
| `npm.cmd run build` | Pass; emits the static build and `dist/_headers`. This build still bundles the stale engine 0.2.0 WASM package. |
| Calibration backtest, 10,000 paths | Lognormal and Student-t each measured 79.1% (43 windows) on 1df7c2 and 97.5% (79 windows) on 221ae6; both fail the required line without changing the threshold. |
| `app/public/validation/report.json` | Rebuilt with engine 0.3.0 and measured native calibration. Summary: 19 passed, 3 failed, 10 skipped. The failures are C1, C2 and V13w; V13w records that the browser WASM package is stale. Python/V8 cases are skipped because their suites could not be run in this environment. |
| Full `scripts/validate.sh` / browser WASM build | Not completed. The first invocation used the Windows Bash launcher and was denied; Git Bash then reached `wasm-pack`, but the sandbox denied the required wasm-bindgen download/install. The committed `app/src/engine-pkg` is still engine 0.2.0 and rejects the new `meanEstimationMonths` field. |
| E2E | Attempted against the local production build, but the browser harness timed out on DevTools `Runtime.enable` before loading the app. No application-level E2E checks completed. The live-URL mode is implemented but not exercised. |
| Live headers, Python suites, npm audit | Not run in this integration pass. |

## Remaining work

1. Rebuild the browser package with the matching wasm-bindgen CLI, then rerun golden vectors, V8 coverage, typecheck, all Vitest, build and e2e. This also resolves V13w. Diagnose the Edge DevTools startup timeout before relying on the E2E run.
2. Run Python reference, data-pipeline and security suites when a Python interpreter is available; run `npm audit --audit-level=high`.
3. Inspect the complete latest Vitest run, verify E2E at 390 px and 1280 px, and measure the lever completion time.
4. Owner creates/pushes the GitHub repository and Cloudflare Pages project; then run the URL-mode E2E and verify live response headers before closing SEC-01.
5. After the required design reviews and owner checks, update the savepoint and ask the owner before any commit.

## Verification pass (Claude, 2026-11-18)

Fresh runs in an environment with Python, Edge and the rebuilt engine 0.3.0 package.

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | 0 errors. |
| Full Vitest | 511 passed, 1 skipped, 0 failed. Fixed: `wording.test.ts` still asserted the iteration-1 headline `41.2%`; CORE-2 (ITERATION_3_PLAN.md) specifies a whole-percent headline, so the assertion now expects `41%`. Interval and wording checks unchanged. |
| `cargo test --release` / clippy `-D warnings` | 47 passed / clean. |
| `data-pipeline` pytest | 83 passed. |
| `reference` pytest (V11) | 11 passed. |
| `security/test_pipeline_security.py` | 46 passed. |
| `node scripts/wasm-hashes.mjs check` | 2 archived binaries match SHA256SUMS. SEC-13 byte scan of 0.3.0 and `engine-pkg`: no user path. |
| `scripts/validate.sh` | Report regenerated: **30 passed, 2 failed, 0 skipped**. V13w now passes (browser package rebuilt). Python and V8 cases ran. Failures are C1/C2 only (see below). |
| Calibration C1/C2 | Honest fail, unchanged numbers: lognormal and Student-t each 79.1% (43 windows, 1df7c2) and 97.5% (79 windows, 221ae6) vs the 85–95% line. Not tuned. |
| `npm run build` | Pass. |
| `npm run e2e` (local production build, Edge) | **36/36 passed**, no console errors, exceptions or CSP violations; framing blocked. Codex's DevTools `Runtime.enable` timeout did not reproduce here (sandbox-specific). Fixed one harness race: the first-contentful-paint entry was read before the browser recorded it (`undefined`); the harness now waits up to 3 s for the entry. The 1,500 ms threshold is unchanged; measured FCP 200 ms. |
| `npm audit --audit-level=high` | **Fails**: new advisory GHSA-fc5q-39xc-vjpf in `picomatch` (dev tooling only, latest 4.0.7 affected, no fix). Recorded as SEC-14, owner decision; CI gate not loosened. |

Still open: SEC-14 decision, Cloudflare deployment + URL-mode e2e + live headers (SEC-01), lever timing measurement, owner design reviews.

Note on `engine-0.3.0.wasm`: `scripts/validate.sh` rebuilt the engine with wasm-pack's own wasm-bindgen and overwrote the archived binary (new SHA-256 `ee93fd4b…`, golden vectors identical, so numerics unchanged). The rebuild is not byte-identical to Codex's build (`b00fbc29…`, locally built wasm-bindgen-cli 0.2.130). The committed archive and hash were restored; the result fingerprint does not depend on wasm bytes. Owner decision: keep the archive immutable per version (change `build-engine.sh` to refuse overwriting) or let each rebuild re-record it.

## Launch plan work (Claude, 2026-11-18, LAUNCH_PLAN.md)

| Item | Result |
|---|---|
| Calibration "error" (Codex note) | Checked: not an implementation bug. Parameter uncertainty is applied (fixed-mean vs uncertainty: 65.1% → 79.1% on 1df7c2, 94.9% → 97.5% on 221ae6, 4,000-path rerun). No look-ahead (estimation uses months before each start). Misses on 1df7c2 are mostly above the band (7 of 9): calm 1962–72 estimates meet the 1980s–90s bull market. Only ~5 / ~8 independent outcomes. Gate unchanged, honest fail. |
| T2 SEC-14 audit gate | `node scripts/audit-check.mjs` PASS (1 allowlisted dev advisory, production clean); `node --test scripts/audit-check.test.mjs` 11/11. |
| T3 `npm run serve` | Shared `app/scripts/static-server.mjs` used by serve and e2e; `staticServer.test.ts` 4/4 (headers incl. CRLF, traversal 404, malformed URL 400). |
| T4 lever timing | e2e: 8 re-runs (10,000 paths each) in 0.3 s. |
| e2e | 35/36. The one failure is the landing first-contentful-paint check (1,688–1,904 ms vs 1,500 ms) under heavy machine load (other apps using CPU). The unchanged HEAD harness shows the same timing, so it is load, not the refactor; earlier today it measured 200 ms. Threshold not changed; re-run on a quiet machine. |
| Vitest (from an uppercase `C:\` path) | all pass. Note: from a lowercase `c:\` working directory vitest fails every file with "failed to find the current suite" (Windows drive-letter case loads vitest twice); not a code issue, CI unaffected. |
| e2e re-run (quiet machine, after push) | **36/36 passed**, first contentful paint 236 ms. Confirms the earlier 1.7–1.9 s reading was machine load. |
| GitHub | Pushed to private `yakup-karatass/Monte_Carlo_Service` (GitHub's initial README commit merged, project README kept). CI runs there on push. |

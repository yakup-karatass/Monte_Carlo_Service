# Security review: RiskLens (Monte Carlo investment-risk web app)

Date: 2026-11-17. Reviewer: security-review agent. Scope: the whole repository at commit `8f6f871`
plus the working tree (iteration 2 in progress). No source was changed. The review added tests
(see §5) and this file.

**Status: complete for the static review. Two tool gaps.** **Update 2026-11-18 (orchestrator, iteration 2):**
SEC-01 to SEC-11 are fixed (SEC-01 until a host is chosen), SEC-12 is accepted, and a new finding SEC-13 is fixed
for new builds. See §7 for each finding's status and evidence; every former `KNOWN GAP` test is now a regression test.

- The gstack `/cso` helper (`gstack-cso-launcher`) is not installed, so the CSO helper-run is
  **not assessed**. Instead, its phase checklist was applied by hand.
- `cargo audit` could not be installed: the Rust toolchain is `windows-gnu` and `dlltool.exe` is
  missing. The Rust lockfile was checked against the OSV database instead (§4).
- `/security-review` needs an `origin` remote, and this repo has none. Its method was applied to the
  whole tree instead.

**Bottom line:** no Critical or High findings. The app has no server, no accounts, no secrets and no
third-party origins. All untrusted input is parsed in the browser by strict allowlist validators, and
React escapes all rendered text. The biggest real risk is the **integrity of the data supply chain**:
the French factor file is downloaded over plain HTTP (SEC-04). Everything else is hardening.

---

## 1. Threat model

**What we protect**
1. **Correctness of the results** shown to users: the main asset. Tampered data or engine code
   would silently mislead someone's investment decision.
2. The user's saved scenarios in IndexedDB. These hold amounts and goals, which are mildly personal
   financial data that never leaves the device.
3. The user's uploaded CSV. It stays in memory and is never sent anywhere.
4. The integrity of the published site: bundle, `engine.wasm`, `data/*.json`,
   `validation/report.json`.
5. Build-time integrity: the npm and cargo dependencies, the Python pipeline, and (later) CI.

**Who could attack, and how they get in**

| Entry point | Who controls it | Defence today |
| --- | --- | --- |
| URL hash (`#/route`) | anyone who sends a link | `parseHash` maps to a fixed allowlist of routes; nothing from the hash is rendered or evaluated (`router.ts`) |
| CSV upload | the user, or a hostile file the user was given | 5 MB / 12k rows / 50 columns / 64-char cells; strict number and date grammar; formula, bidi, control and HTML characters rejected; ids made safe (`data/csv.ts`, `sanitize.ts`) |
| `data/manifest.json`, `data/snapshot-*.json` | the site host, or a build-time MITM | strict key allowlists, `__proto__`/`constructor`/`prototype` rejected, size and depth caps, SHA-256 self-checksum, URL fields http(s)-only (`snapshots.ts`) |
| `validation/report.json` | the site host | field-by-field copy into fresh objects; text capped at 600 chars; rendered as text (`validationReport.ts`) |
| IndexedDB rows | same-origin script, a browser extension, the user via devtools | every row is re-validated on read (`isSavedScenario`), forbidden keys rejected, size capped; `sim.validate` runs again before any run (`store/index.ts`, `runSimulation.ts:33`) |
| `postMessage` between the page and the workers | same-origin code only (dedicated module workers) | typed protocol; run-id check; merger checks sizes (`workerCore.ts`, `merger.ts`) |
| wasm boundary (`WasmEngine(specJson)`) | the app's own buildSpec | the engine re-validates everything: `deny_unknown_fields`, caps on paths, batches, assets and horizon, finite-number and PSD checks (`spec_validation.rs`) |
| Python pipeline downloads | FRED, GitHub raw, Dartmouth (the French library) **over HTTP**, or a network MITM | SHA-256 recorded at fetch time; zip has a single member and a size cap; spot checks on known months (`fetch.py`, `checks.py`) |
| npm, crates.io, PyPI | package maintainers | exact version pins; `package-lock.json` v3 with integrity hashes for every package; `Cargo.lock` |

**Trust boundaries:** (1) the page vs. its data files: the files are validated even though they are
same-origin. (2) The main thread vs. the workers and wasm: the engine never trusts the spec.
(3) The browser vs. the user's files and storage. (4) The build machine vs. the internet: the
pipeline and the package registries. A static host has no server-side attack surface (ADR-001), so
there is no authn/authz, no SSRF, no SQL injection and no session handling to review.

## 2. Findings

Severity is judged in context: a static site with no secrets, where the realistic attacker is a
hostile data file, a compromised network path at build time, or a framing page.

| ID | Severity | Location | Description | Exploit scenario | Recommended fix |
| --- | --- | --- | --- | --- | --- |
| SEC-04 | **Medium** | `data-pipeline/mcdata/sources.py:103`, `:168`; `fetch.py:22` | The French factor zip and its license page are downloaded over **plain HTTP**, with no expected hash pinned (trust on first use). `urllib` follows redirects, including HTTPS→HTTP. GitHub-raw sources track the mutable `main` branch. | An attacker on the maintainer's network (café Wi-Fi, hostile ISP or proxy) changes monthly factor returns in transit. The checksum is recorded *after* download, so the tampered bytes become the "trusted" raw file. The spot checks cover a handful of months, so other months can be shifted unnoticed. Every user's bootstrap and replay results are then quietly biased. | Pin the expected SHA-256 of each raw file in `sources.py` (or `lineage.json`) and fail on mismatch. On refresh, review the diff by hand and update the pin. Try `https://` first and use HTTP only with a pinned hash. Refuse HTTPS→HTTP redirects with a custom `HTTPRedirectHandler`. Pin GitHub-raw URLs to a commit SHA instead of `main`. Commit or archive the raw zip so rebuilds don't refetch. |
| SEC-01 | Low | `app/vite.config.ts:27` (meta CSP) | The CSP is delivered by a `<meta>` tag. That cannot carry `frame-ancestors`, `report-to` or `sandbox`, so nothing prevents the site from being framed. No hosting headers config exists yet. | A hostile page frames RiskLens and overlays its controls (clickjacking), for example to trick a user into deleting saved scenarios. The impact is low: there are no credentials and no payments. | When a host is chosen, send the CSP as an HTTP header (Netlify/Cloudflare `_headers`, or GitHub Pages behind a CDN), with `frame-ancestors 'none'`, plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (all off), and `Cross-Origin-Opener-Policy: same-origin`. Keep the meta tag as a fallback. |
| SEC-02 | Low | `app/vite.config.ts:12` | `style-src 'unsafe-inline'`. React's `style={}` props go through the CSSOM, which CSP does not restrict, so this may be removable. | It only matters if an HTML-injection bug appears later. Then CSS injection could exfiltrate attribute values or restyle the UI to mislead. | Remove `'unsafe-inline'` from `style-src`, then run the built app and the Playwright smoke test. If a library needs inline `<style>`, use a hash. Test: `KNOWN GAP SEC-02`. |
| SEC-03 | Low | `app/vite.config.ts:11` | `worker-src 'self' blob:`: the built bundle creates no blob workers (checked `dist/assets`). | `blob:` lets injected script start a worker from attacker-built code. That is defence in depth only. | Use `worker-src 'self'`. Test: `KNOWN GAP SEC-03`. |
| SEC-05 | Low (hardening) | `app/vite.config.ts:8-19` | Trusted Types are not enforced. The source has no DOM sinks today; the static scan proves it. | A future dependency or code change that adds an `innerHTML` sink would not be blocked by the browser. | Add `require-trusted-types-for 'script'; trusted-types 'none'` (React 19 does not need a policy unless `dangerouslySetInnerHTML` is used), then verify the build in Chromium. Test: `KNOWN GAP SEC-05`. |
| SEC-06 | Low (availability) | `app/src/sim/validate.ts:10` vs `ui/wizard/draft.ts:77`; `sim/runState.ts:32` | The validator allows 1,000,000 paths, but the UI offers at most 200,000. `RunState` allocates a `BatchMerger` (`pathCount × years × 4 B` yearly array) for **every** model × portfolio combination up front. 1M paths × 50 years × 3 models × 3 portfolios ≈ 1.8 GB. | A saved scenario edited in IndexedDB (or a future share or import feature) carrying `pathCount: 1000000` crashes the tab with out-of-memory. This is self-inflicted today. | Make the validator cap match the UI (200k), or add a memory-budget check: `pathCount·(years+3)·combos·4 B ≤ ~512 MB`, with a friendly error. |
| SEC-07 | Low (robustness) | `app/src/workers/workerCore.ts:32,57,63`; `statsCore.ts:7-13` | Message handlers don't validate the shape of messages. A `null` message throws again inside `catch` (`msg.runId`), and the rejected promise **wedges the queue**: later messages are never handled. An unknown `type` is treated as a `batch`. The stats worker throws on `null`. | Only same-origin code can post to these workers, so this is not attacker-reachable today. A bug in the pool (or a future feature) would hang a run silently instead of reporting an error. | Check the message shape at the top (`typeof msg === "object" && msg !== null && (msg.type === "load" \|\| msg.type === "batch")`). Read `runId` defensively in `catch`. Use `queue = queue.then(...).catch(() => {})` so one failure can't wedge the queue. Tests: `KNOWN GAP SEC-07` ×3. |
| SEC-08 | Low (robustness) | `app/src/sim/validate.ts:52` (and `r.data.kind` reads) | `validateRequest` throws a `TypeError` instead of returning errors when `portfolios` or `data` is missing. The store's `isStoredRequest` guards the known path. | A malformed request from a new entry point (import, share link) produces an unhandled exception instead of a user message. | Add a shape guard at the top of `validateRequest` (arrays and objects present). Test: `KNOWN GAP SEC-08`. |
| SEC-09 | Info | `app/src/sim/merger.ts:44-56` | `add()` doesn't check that `batchIndex` is an integer or that the `maxDrawdown`/`flags` lengths are right. Short arrays leave zeros in place silently. | Worker output is trusted (the app's own wasm), so this is only reachable through a bug. The result would be wrong drawdown or goal figures without an error. | Add `Number.isInteger(batchIndex)` and length checks for `maxDrawdown` and `flags`. Test: `KNOWN GAP SEC-09`. |
| SEC-10 | Info | `app/src/data/sanitize.ts:99` | `isSafeUrl` accepts `http:`. URLs are only ever rendered as text today, never as `href`. | If license URLs become links later, `http:` links leak navigation in cleartext. | Accept `https:` only, after the backend switches the one HTTP source URL (SEC-04). Test: `KNOWN GAP SEC-10`. |
| SEC-11 | Info | `app/public/engine/engine-0.1.0.wasm`, `engine-0.2.0.wasm` (committed binaries) | Archived engine binaries are committed and shipped (`dist/engine/`). No recorded hash or reproducible-build check ties them to the source. They are not executed by the app today; only `src/engine-pkg` is. | A swapped binary in a PR would not be noticed in review, and the result fingerprints that reference it could no longer be trusted. | Record each archived `.wasm`'s SHA-256 in a committed manifest. In CI, rebuild the current version and compare hashes. Review binary diffs explicitly (CODEOWNERS). |
| SEC-12 | Info | `app/vite.config.ts:47` | Production source maps are published. | The source is not secret (the project is meant to be open), so this only exposes comments and paths. | Acceptable. Set `sourcemap: "hidden"` if that's ever unwanted. |

**Checked and found sound (with evidence):**
- No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write` or similar
  sinks in shipped source (`staticScan.test.ts`). The 2 `innerHTML` mentions in the built bundle are
  React-DOM internals.
- All `<a href>` values come from `href(route)`. Data-supplied URLs are never rendered as links.
- `theme-init.js` reads `localStorage` and writes only `"light"` or `"dark"` to an attribute.
- Prototype pollution: every module that parses fetched or stored JSON rejects forbidden keys. The
  validation-report reader copies only allowlisted fields. Asset ids can never be `Object.prototype`
  keys.
- ReDoS: every regex is anchored and runs on inputs capped at 64 chars per cell. Pathological 5 MB
  inputs parse or reject in well under 3 s (`rendering.test.tsx`).
- The wasm engine rejects oversized and invalid specs on its own: 10M path cap, 100k batch cap, ≤10
  assets and portfolios, horizon 1–50, finite and range checks, unknown fields, 100k-deep nesting
  (serde recursion limit), `1e999` (tested against the real wasm in `limits.test.ts`).
- Zip handling: in-memory only (zip-slip is impossible: nothing is extracted to disk); exactly one
  expected member; size capped while reading; lying size headers and bombs rejected
  (`test_pipeline_security.py`).
- Secrets: a pattern scan of all tracked files (AWS, GitHub, Anthropic, Stripe and Slack tokens,
  private keys, `api_key=`/`password=`/`token=`) found nothing. There is 1 commit in history. FRED
  CSV endpoints need no API key. gitleaks is not installed; install it and add it as a pre-commit and
  CI step.
- `.gitignore` excludes `node_modules`, `dist`, `target`, `.venv`, `data-pipeline/raw/` and
  `engine-pkg`.

## 3. GitHub Actions hardening guidance (for the backend agent's `.github/workflows/`)

No workflow existed at review time. When they land:
1. Top-level `permissions: contents: read`. Grant `pages: write` / `id-token: write` only to the
   deploy job.
2. Pin every action by **full commit SHA** with a version comment
   (`actions/checkout@<40-hex> # v4.2.2`). Enable Dependabot for `github-actions`, `npm`, `cargo`
   and `pip`.
3. Don't use `pull_request_target` or `workflow_run` with a PR checkout. Never interpolate
   `${{ github.event.* }}` into `run:`; pass it through `env:`.
4. `actions/checkout` with `persist-credentials: false`.
5. `npm ci` (never `npm install`). Consider `--ignore-scripts`: only `fsevents` has an install script,
   and it's macOS-only. Install the Rust toolchain with a pinned version
   (`rust-toolchain.toml`), use `cargo build --locked`, and install `wasm-pack` at a pinned version
   with checksum verification.
6. CI security steps: `npm audit --audit-level=high` (it is clean today, so it can block right away),
   `npm audit signatures`, `cargo audit` (on ubuntu runners), gitleaks (`--redact`), and
   `vitest run src/security`.
7. Deploy only from `main`, through an environment with required reviewers. Build artifacts go only
   from the build job to the deploy job (`actions/upload-pages-artifact`). Don't share caches
   between untrusted PR jobs and the deploy job.

## 4. Dependency audit (real output, 2026-11-17)

```
$ cd app && npm audit
found 0 vulnerabilities
$ npm audit --omit=dev
found 0 vulnerabilities
$ npm audit signatures
audited 98 packages in 2s
98 packages have verified registry signatures
43 packages have verified attestations
```
`package-lock.json`: lockfileVersion 3, 149 entries, **every one has an `integrity` hash**, the only
resolved host is `registry.npmjs.org`, and the only install script is `fsevents` (optional,
macOS-only). `package.json` pins every dependency exactly (no `^` or `~`). Runtime dependencies are
only `react` and `react-dom`.

```
$ cargo install cargo-audit --locked
error: error calling dlltool 'dlltool.exe': program not found
error: failed to compile `cargo-audit v0.23.0`
```
Fallback: all 29 crates in `engine/Cargo.lock`, plus PyPI `pytest==9.2.0` and `numpy==2.2.6`, were
queried against the OSV API (`api.osv.dev/v1/querybatch`, sending package names and versions only):
```
queried 31 vulnerable 0
```
Rust dependencies are pinned exactly for the RNG crates and `wasm-bindgen` (ADR-004), and
`Cargo.lock` is committed. `serde` and `serde_json` use caret ranges, but the lockfile fixes them.
Use `cargo build --locked` in CI.

## 5. Security tests added

The full description and commands are in `security/README.md`. All tests are new files; no existing
file was modified.

| File | Tests | Result |
| --- | --- | --- |
| `app/src/security/csp.test.ts` | 11 (3 known-gap) | pass |
| `app/src/security/staticScan.test.ts` | 16 | pass |
| `app/src/security/limits.test.ts` | 39 (1 known-gap) | pass, against the real wasm engine |
| `app/src/security/workerProtocol.test.ts` | 10 (4 known-gap) | pass |
| `app/src/security/rendering.test.tsx` | 26 (1 known-gap) | pass |
| `security/test_pipeline_security.py` | 29 (2 xfail) | 27 passed, 2 xfailed |

`npx vitest run src/security` → **5 files, 93 passed, 9 expected-fail** (each `KNOWN GAP` test was
checked to fail for the stated reason: it was flipped to a plain `it`, failed with the expected
assertion, and was flipped back). The known-gap tests turn red once the matching finding is fixed,
and then become regression tests. The full app suite (`npx vitest run`) also passes with the new
files: 31 files passed and 1 skipped; 415 tests passed, 9 expected-fail, 1 skipped.

## 6. Prioritised fix list for the orchestrator

1. **SEC-04 (backend / data-pipeline): pin raw-file SHA-256 hashes, prefer HTTPS, block HTTPS→HTTP
   redirects, pin GitHub-raw URLs to a commit.** This is the only finding that can corrupt results for
   every user. Afterwards, delete the entries in `HTTP_EXCEPTIONS` and `HTTP_LICENSE_EXCEPTIONS` in
   `security/test_pipeline_security.py`.
2. **CI (backend, while writing `.github/workflows/`):** apply §3, and add `npx vitest run
   src/security`, `npm audit --audit-level=high`, `cargo audit` and gitleaks as blocking steps.
3. **SEC-01 (frontend, with deploy):** set real security headers, including `frame-ancestors 'none'`,
   on the chosen host.
4. **SEC-03 + SEC-02 + SEC-05 (frontend, `vite.config.ts`):** tighten the CSP. Drop `blob:`, try
   dropping `'unsafe-inline'` from `style-src`, and add Trusted Types. Verify in a real browser, then
   flip the three `it.fails`.
5. **SEC-06 (backend):** make the path cap match the UI, or add a memory-budget check.
6. **SEC-07 / SEC-08 / SEC-09 (backend):** shape guards in the workers, `validateRequest` and
   `BatchMerger`. Small changes; flip the matching tests.
7. **SEC-11 (backend):** add a hash manifest for the archived `.wasm` files, plus a reproducibility
   check in CI.
8. **SEC-10, SEC-12:** optional.

## 7. Finding status after the iteration-2 fixes (orchestrator, 2026-11-18)

| ID | Status | What changed | Evidence (regression tests) |
| --- | --- | --- | --- |
| SEC-04 | **Fixed** | `PINNED_SHA256` for every raw download and `PINNED_LICENSE_SHA256` for the HTTP license page (`data-pipeline/mcdata/sources.py`). `fetch.download_pinned` tries HTTPS first; plain HTTP only for `PLAIN_HTTP_SOURCES` (the Ken French zip, whose HTTPS URL still answers 404 on 2026-11-18) and only when the bytes match the pin, with no override. Changed HTTPS files need `build.py fetch --accept-changed` after review. `_NoDowngradeRedirect` refuses HTTPS→HTTP redirects. GitHub raw URLs pinned to commit `87a2284` (its files hash-match the raw downloads). Fetch writes nothing if any check fails. | `security/test_pipeline_security.py` (46 pass, 0 xfail): HTTPS-or-pinned per source, every source pinned, raw GitHub URLs on a 40-hex commit, redirect refusal, tampered HTTP bytes rejected even with `--accept-changed`, unpinned HTTP refused, pins equal `raw/2026-11-17-2/fetch_log.json`. Rebuild from raw is byte-identical for `1df7c2`, `221ae6`, `1fbb07`. |
| CI (§3) | **Done; not yet run on GitHub (no remote)** | `.github/workflows/ci.yml`: `permissions: contents: read`, all 4 actions pinned by full SHA with version comments, `persist-credentials: false`, `npm ci --ignore-scripts`, blocking `npm audit --audit-level=high` + `npm audit signatures` + `cargo audit` (0.23.0, Linux), security suites (`vitest run src/security`, pipeline pytest), `wasm-hashes.mjs check`, `--locked` clippy, production build + dist CSP check. `.github/dependabot.yml` for actions, npm, cargo, pip. gitleaks not added (needs a pinned binary download). | `app/src/security/ci.test.ts` checks the workflow statically (SHA pins, read-only token, no `pull_request_target`, no `github.event` interpolation, audits present, no `continue-on-error`). |
| SEC-01 | **Fixed for hosts that read `_headers`; open until a host is chosen** | The build emits `dist/_headers` (from `SECURITY_HEADERS` in `vite.config.ts`): CSP + `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP and CORP. `app/README.md` "Hosting headers" covers Netlify/Cloudflare (as is), GitHub Pages (needs a CDN), nginx/Apache/CloudFront. | `csp.test.ts` (headers content; dist `_headers` equals the generated text). `npm run e2e` serves `dist/` with these headers and checks that a page on another origin cannot frame the app (red-checked: with `E2E_NO_HEADERS=1` that check fails). |
| SEC-02 | **Fixed** | `style-src 'self'` (no `'unsafe-inline'`): React `style={}` uses the CSSOM, which CSP does not restrict; there are no `<style>` elements or `style=""` attributes in the markup. | `csp.test.ts`; e2e on the production build: 0 CSP violations across landing, 4 model runs, saved scenarios and the Validation page. |
| SEC-03 | **Fixed** | `worker-src 'self'`. | `csp.test.ts`; e2e runs both worker types with 0 violations. |
| SEC-05 | **Fixed** | `require-trusted-types-for 'script'; trusted-types default`. `src/ui/lib/trustedTypes.ts` installs the only allowed policy, `default`, with `createScriptURL` for same-origin `.js`/`.ts` URLs only (the `new Worker(...)` sinks) and no `createHTML`/`createScript`. | `csp.test.ts` (rejects foreign, `data:`, `blob:`, `javascript:` and non-script URLs). e2e: workers start, and a deliberate `innerHTML = "<b>"` and `new Worker("https://evil…")` are both blocked with `TypeError`. |
| SEC-06 | **Fixed** | `MAX_PATHS = 200_000` (the wizard's largest choice) plus a memory budget: `pathCount × (4·years + 13) B × sampling models × portfolios ≤ 512 MiB` (replay excluded: one path per window), with a readable error. The wizard's largest run needs about 383 MB. | `limits.test.ts`: cap equals `max(PATH_COUNTS)`, largest wizard run accepted, over-budget run refused with the memory message. |
| SEC-07 | **Fixed** | `workerCore`: shape check of every message (object, numeric `runId`, `type` load/batch, string `specJson`, job with a string model and non-negative integer indices); `runId` read defensively; the queue continues after any failure. `statsCore` never throws and answers `id: -1` to malformed messages. | `workerProtocol.test.ts`: null message → error, then the next load works; unknown type rejected; 4 malformed jobs and a non-string spec rejected; null stats request → error. |
| SEC-08 | **Fixed** | `validateRequest` starts with a structural guard (request, portfolios, weights, models, data source, assumption assets) and returns messages instead of throwing. | `limits.test.ts`: 8 malformed shapes return errors. |
| SEC-09 | **Fixed** | `BatchMerger.add` requires an integer `batchIndex` and correct `maxDrawdown`/`flags` lengths. | `workerProtocol.test.ts`. |
| SEC-10 | **Fixed** | `isSafeUrl` accepts `https:` only (no bundled URL field uses `http:`). | `rendering.test.tsx`. |
| SEC-11 | **Fixed** | `app/public/engine/SHA256SUMS` records each archived `.wasm`; `scripts/build-engine.sh` re-records only the version it builds; `node scripts/wasm-hashes.mjs check` fails on an unlisted or changed binary (blocking CI step before the build). After the CI rebuild a hash difference is only a warning (cross-OS builds may differ). CODEOWNERS not added (no remote or team yet). | `ci.test.ts` (hashes match the manifest). |
| SEC-12 | **Accepted** | Source maps stay public: the code is meant to be open. Use `sourcemap: "hidden"` if that changes. | n/a |
| SEC-13 (new, Info) | **Fixed for new builds** | The release wasm embedded the builder's absolute cargo-registry path, including the Windows user name (8 strings like `C:\Users\<name>\.cargo\registry\...`). `build-engine.sh` now passes `--remap-path-prefix` for `CARGO_HOME` (→ `/cargo`) and the checkout (→ `/src`). The rebuilt `engine-0.2.0.wasm` has no user path; numerics are unchanged (golden vectors pass). **`engine-0.1.0.wasm`, already committed in `8f6f871`, still contains it**; replacing an archived binary changes its recorded hash, so the owner decides. | Byte scan of both binaries; `wasm_golden.mjs` PASS. |

**Remaining security work:** choose a host and verify the headers live (SEC-01); run the CI workflow once a remote
exists; add gitleaks (pinned binary) and CODEOWNERS for `app/public/engine/` and `app/public/data/`; decide about
`engine-0.1.0.wasm` (SEC-13); `cargo audit` locally needs MinGW `dlltool` or the MSVC toolchain (CI runs it on Linux).

## 8. Iteration 3 review (Claude, 2026-11-18)

| ID | Status | What was found | Evidence / next step |
|---|---|---|---|
| SEC-14 (new, High per advisory, low real exposure) | **Mitigated (owner decision R2, 2026-11-18): narrow expiring exception** | `npm audit --audit-level=high` fails: GHSA-fc5q-39xc-vjpf (ReDoS in `picomatch` extglobs) reaches `vite`, `vitest`, `@vitejs/plugin-react` (6 entries). The advisory marks every version affected; the installed `picomatch@4.0.7` is the latest release, and npm's "fix" is a vitest downgrade. picomatch is build/test tooling only: it never ships in `dist/` and only matches glob patterns from the project's own config, never user input. | The blocking CI audit step will fail until upstream ships a fix. The check was **not** loosened. Options for the owner: wait for a patched release and add an `overrides` pin, or accept the advisory explicitly for dev-only tooling with an expiry date. |
| SEC-13 recheck | Still fixed | `engine-0.3.0.wasm` (Codex build) and the generated `src/engine-pkg/engine_bg.wasm` contain no user path. | Byte scan, 0 matches. |
| SEC-01 | Open | No deployment yet. | Close once the site is hosted with `dist/_headers` and the URL-mode e2e passes. |

**SEC-14 resolution (2026-11-18, owner answer "Narrow exception").** CI now runs `node scripts/audit-check.mjs` instead of `npm audit --audit-level=high`. It fails on any high/critical advisory in production dependencies (no exceptions possible), on any high/critical advisory not matched by exact GHSA id + package in `security/audit-allowlist.json`, on an expired entry, on an invalid entry (wildcards, no reason, expiry > 90 days) and closed on any npm error. One entry: GHSA-fc5q-39xc-vjpf / picomatch, expires 2027-02-16. Tests: `scripts/audit-check.test.mjs` (11), `app/src/security/ci.test.ts` (allowlist valid, CI wiring). Live run: PASS, production audit clean.

**New hardening found while extracting the local server (`app/scripts/static-server.mjs`):** the e2e server crashed on a malformed percent-encoded URL (`decodeURIComponent` throw); it now answers 400. `_headers` parsing accepts CRLF. `npm run serve` binds 127.0.0.1 only. Tests: `app/src/security/staticServer.test.ts`.

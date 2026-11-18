# Security tests

Automated checks from the security review (`../docs/SECURITY_REVIEW.md`). They add tests only and change no
application source.

## Where they are

| File | What it checks |
| --- | --- |
| `app/src/security/csp.test.ts` | The CSP that `vite.config.ts` injects: strict `script-src` (only `'wasm-unsafe-eval'`), `object-src 'none'`, `base-uri`, `form-action`, `connect-src 'self'`, no third-party origins, no inline scripts, `theme-init.js` writes only an allowlisted value. When `app/dist/index.html` exists, the same checks run on the built file. |
| `app/src/security/staticScan.test.ts` | Static scan of shipped `src/` for `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML`/`insertAdjacentHTML`, `document.write`, `eval`, `new Function`, string timers, `javascript:` URLs, wildcard `postMessage`, `srcdoc`, `importScripts`, dynamic `import(variable)`. It also checks that every `<a href>` comes from the router's `href()` and that modules parsing JSON also reject prototype-polluting keys. |
| `app/src/security/limits.test.ts` | Hostile `RunRequest`s (huge or non-finite `pathCount` and horizon, bad seeds, too many portfolios or assets) are rejected by `validateRequest`. Hostile `EngineSpec`s are rejected by the **real wasm engine** on its own (`validate_spec` and the `WasmEngine` constructor): engine caps, unknown fields, `__proto__`, 100k-deep nesting, `1e999`, out-of-range `run_batch` indices. |
| `app/src/security/workerProtocol.test.ts` | Sim worker: batch before load, wrong run id, invalid spec, out-of-range or missing job. Stats worker: malformed request. Main thread: `BatchMerger` rejects wrong-size, out-of-range and duplicate batches. |
| `app/src/security/rendering.test.tsx` | XSS payloads in snapshot labels, caveats and license text render as text with no injected elements. `isSafeUrl` rejects `javascript:` (in any case, with leading whitespace or a tab inside), `data:`, `vbscript:`, `file:`, `blob:` and protocol-relative URLs. A correctly signed snapshot with a `javascript:` licenseUrl is rejected. The CSV parser finishes pathological inputs in under 3 s (ReDoS and CPU). `Object.prototype` is not polluted. |
| `app/src/security/ci.test.ts` | `.github/workflows/ci.yml` stays hardened (actions pinned by SHA, read-only token, audits and security suites present); archived engine binaries match `app/public/engine/SHA256SUMS`. |
| `security/test_pipeline_security.py` | Python pipeline: sources use HTTPS, or plain HTTP only with a pinned SHA-256; every raw download is pinned; GitHub raw URLs are pinned to a commit; HTTPS→HTTP redirects are refused; tampered or unpinned HTTP downloads are rejected; the zip reader rejects zip-slip names, extra members, zip bombs and lying size headers; a non-zip is rejected. Runs offline. |

The CSV malicious samples (`data-pipeline/samples/malicious/`), the snapshot `__proto__` checks and the
IndexedDB row checks are already covered by `app/src/data/security.test.ts` and `app/src/store/store.test.ts`.
These files do not repeat them.

## Known gaps are tests too

**Status 2026-11-18:** there are no open `KNOWN GAP` tests. SEC-02/03/04/05/06/07/08/09/10 were fixed and their
tests flipped to regression tests (SECURITY_REVIEW.md §7). New: `app/src/security/ci.test.ts` (CI workflow
hardening, archived wasm hashes) and the browser-level checks in `app/e2e/run-e2e.mjs` (no CSP/Trusted Types
violations, Trusted Types enforced, framing refused with the `_headers` CSP).

Tests whose names start with **`KNOWN GAP SEC-xx`** use `it.fails` (vitest) or `pytest.xfail`. Each one
records an open finding from `SECURITY_REVIEW.md`, so the suite stays green while the finding is open.
When someone fixes the finding, the test turns red ("expected to fail but passed"). Then change
`it.fails` to `it`, or remove the xfail entry, so the fix stays locked in.

## Commands

```bash
# From app/: all app tests, including the security suite (pretest builds the wasm engine if missing)
npm test

# Only the security suite
npx vitest run src/security

# CSP of the real build output (the dist checks are skipped if app/dist is missing)
npm run build && npx vitest run src/security/csp.test.ts

# From the repo root: Python pipeline checks
python -m pytest security/test_pipeline_security.py -q

# Dependency audits
cd app && npm audit && npm audit signatures
# Rust: needs cargo-audit. On the windows-gnu toolchain it needs dlltool (MinGW binutils),
# or install the MSVC toolchain. Then run from engine/:
cargo audit
```

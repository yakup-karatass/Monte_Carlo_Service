# TODOS

## Deferred from iteration 3 (gstack CEO review, 2026-11-18)
- **Share links** (D6): inputs in the URL fragment so a friend opens the same result. Deferred because the LinkedIn launch links to the site itself and share links add a privacy surface. Before building: security review of fragment contents, privacy warning in UI, tests that no inputs reach the server. Good post-launch follow-up post.

## Deferred from the launch plan (gstack CEO review, 2026-11-18, LAUNCH_PLAN.md)
- **Public deployment (R1, owner: "deploy locally for beginning… I don't add any API Key").**
  - What: publish on Cloudflare Pages, run `npm run e2e -- <live URL>`, verify live headers, close SEC-01.
  - Why: a public link for the LinkedIn launch.
  - Blocker found: Cloudflare's git build cannot compile the Rust/WASM engine (`app/src/engine-pkg/` is gitignored; `app/scripts/ensure-engine.mjs` calls `scripts/build-engine.sh`). Recommended route: a GitHub Actions job after green CI that uploads `app/dist` with `wrangler pages deploy` (Direct Upload), using `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. Alternatives considered: Rust in the Cloudflare build command (slow, not test-gated), committing `engine-pkg` (weakens SEC-11).
  - Also decide first: the bundled equity data is development-only (data_sources.md); a public site serves it.
  - Effort: human M / CC S. Priority: P1 when the owner decides to publish. Depends on: owner Cloudflare account + token.
- **SEC-14 allowlist expiry 2027-02-16.** Remove the picomatch entry from `security/audit-allowlist.json` once a fixed release exists (the gate warns when it is unused); if still unfixed at expiry, re-decide. Priority: P2.

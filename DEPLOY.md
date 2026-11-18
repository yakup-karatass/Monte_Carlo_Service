# Deploy RiskLens to Cloudflare Pages

> **Status (2026-11-18): deferred by the owner; not ready as written.** The site runs locally with `cd app && npm run serve` (production build with the same `_headers`). Before using this guide, fix the build route: Cloudflare's git build image has no Rust or wasm-pack, and `app/src/engine-pkg/` is not committed, so `npm run build` there would try to compile the engine and fail. The recommended route (LAUNCH_PLAN.md R1, TODOS.md) is to let GitHub Actions build and test, then upload `app/dist` with `wrangler pages deploy` (needs a Cloudflare API token as a GitHub secret).

This project is a static Vite site. Cloudflare Pages serves the contents of `app/dist/`; the build also writes `dist/_headers`, which supplies the security headers needed to block framing (SEC-01). The app has no server-side functions or secrets.

## 1. Create the repository and Cloudflare project

1. Create a GitHub repository and push this project. Keep the repository private or public according to your preference; do not add a license file as part of deployment.
2. In Cloudflare, open **Workers & Pages → Create application → Pages → Connect to Git** and select the repository.
3. Set the production branch to the branch you intend to publish.
4. Set the build configuration:

   | Setting | Value |
   |---|---|
   | Root directory | `app` |
   | Build command | `npm ci && npm run build` |
   | Build output directory | `dist` |
   | Production branch | Your release branch |

`npm run build` typechecks the app, builds the Rust/WASM engine when needed, then creates the static site. Node.js 24 is the tested version.

The checked-in `app/wrangler.jsonc` describes the Pages output directory for Wrangler use. If Cloudflare asks you to confirm settings from the configuration file, check that they match the production project before accepting; the Wrangler file becomes configuration source of truth when used for deployment. Cloudflare's Pages build settings support the Vite build command and `dist` output directory. [Cloudflare Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/), [Wrangler Pages configuration](https://developers.cloudflare.com/pages/functions/wrangler-configuration/).

## 2. Verify the first deployment

1. Wait for the production deployment to finish and open its `*.pages.dev` URL.
2. Check the landing page, complete the three-step beginner flow, run a simulation, open the Validation page, and confirm the validation report loads.
3. Inspect the production response headers. The root page must include `Content-Security-Policy` with `frame-ancestors 'none'` and `X-Frame-Options: DENY`; verify the other headers against `app/dist/_headers`.
4. From `app/`, run the live-site end-to-end check:

   ```bash
   npm run e2e -- "https://YOUR-PROJECT.pages.dev"
   ```

   The check should cover the beginner flow, levers, answer-first results, Validation page, browser console/CSP errors, and framing protection.

5. Record the deployment URL, commit identifier, header check, and e2e result in `INTEGRATION_REPORT.md`. Mark SEC-01 closed in `SECURITY_REVIEW.md` only after the live headers and framing check pass.

## 3. Custom domain (optional)

Add a domain from the Pages project’s **Custom domains** settings after the `pages.dev` deployment is verified. Repeat the response-header and live-site checks against the custom domain.

## Deployment notes

- The application uses hash-based navigation, so it does not need rewrite rules.
- Do not deploy a manually copied directory; deploy the generated `app/dist/` so `_headers` stays with the site.
- Cloudflare Pages deployments created from Git install and build the repository content. This deployment guide is preparatory; the project owner creates the GitHub repository, Cloudflare account, and production project.

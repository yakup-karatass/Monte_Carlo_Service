# RiskLens web app

Vite + React + TypeScript (strict). Everything runs in the browser; the site is static.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Typecheck, then build the static site into `dist/` (relative URLs, `base: "./"`) |
| `npm run preview` | Serve the built site locally |
| `npm run typecheck` | Two programs: `tsconfig.json` (UI, sim, data, store, tests; DOM + Node types) and `tsconfig.worker.json` (worker entry points with the WebWorker lib, which conflicts with DOM) |
| `npm test` | Vitest (jsdom by default; files may opt into `// @vitest-environment node`). `pretest` builds the wasm engine if `src/engine-pkg/` is missing |
| `npm run build:engine` | Rebuild the wasm engine (`../scripts/build-engine.sh`) |
| `npm run validate` | Full validation suite → `public/validation/report.json` (`../scripts/validate.sh`) |
| `npm run e2e` | Build, then the full-app end-to-end test in headless Edge/Chrome (`e2e/run-e2e.mjs`) |

## Layout and ownership

| Path | Owner | Notes |
|---|---|---|
| `src/contracts/` | shared, read-only | `SimulationApi`, `DataApi`, `ScenarioStore`, `RunRequest`, `RunResult` |
| `src/sim/`, `src/workers/`, `src/engine-pkg/`, `public/engine/` | backend | engine glue, worker pool, wasm-pack output |
| `src/data/`, `src/store/`, `public/data/` | database | snapshots, CSV parsing, IndexedDB scenarios |
| everything else (`src/ui/`, `src/main.tsx`, configs, `index.html`) | frontend | |

`src/ui/services.ts` is the only file that chooses service implementations (real module or the
mocks in `src/ui/mocks/`). Switch there; nothing else imports a service directly.

## Build details

- **Workers** are ES modules (`worker: { format: "es" }`) so they can import the wasm-pack
  `--target web` glue in `src/engine-pkg/`. The glue finds the binary with
  `new URL("engine_bg.wasm", import.meta.url)`, which Vite emits as a hashed asset in dev and build.
  No COOP/COEP headers are needed (no `SharedArrayBuffer`, ADR-003).
- **Content Security Policy** is injected into `index.html` at build time only (dev needs React
  Refresh's inline script): `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`,
  `worker-src 'self'`, `style-src 'self'` (no `'unsafe-inline'`: React `style={}` props use the
  CSSOM, which CSP does not restrict), Trusted Types required with only the `default` policy
  (`src/ui/lib/trustedTypes.ts`: same-origin worker script URLs only, no HTML or script strings),
  no third-party origins. There are no analytics, trackers, cookies or web fonts.

## Hosting headers (SEC-01)

A `<meta>` CSP cannot carry `frame-ancestors`, so framing protection needs real HTTP headers. The
build writes them to `dist/_headers` (generated from `SECURITY_HEADERS` in `vite.config.ts`):
the same CSP plus `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options:
nosniff`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` that turns devices and sensors off,
`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`, plus a
long cache for the hashed `/assets/*`.

- **Netlify, Cloudflare Pages:** `dist/_headers` is read as is; deploy `dist/`.
- **GitHub Pages:** cannot set headers. Put a CDN in front (e.g. Cloudflare) and copy the headers
  from `dist/_headers` into a response-header rule, or accept that framing is not blocked there.
- **nginx / Apache / S3+CloudFront:** copy each `Name: value` line into `add_header` /
  `Header set` / a response-headers policy. Serve `.wasm` as `application/wasm`.

`npm run e2e` serves `dist/` with these headers and checks that a page on another origin cannot
frame the app.
- **Routing** is hash-based (`#/plan`, `#/results`, ...) so any static host works without rewrites.
- The theme is applied before first paint by `public/theme-init.js` (an external file, so the CSP
  needs no inline-script exception).

## Charts: hand-written SVG, no charting library

Decision: the charts are small React components that write SVG directly (`src/ui/charts/`).
No runtime charting dependency.

Why:
- The engine already aggregates. `RunResult` carries yearly percentile bands, a binned histogram
  and at most 200 example paths, so the UI never draws 100,000 marks. A general charting library
  would add 50–200 kB for axes and tooltips we need in a few dozen lines.
- Measured in headless Edge (software rendering, 1440×900, numbers include two animation frames):

  | Test | Time |
  |---|---|
  | Bin 100,000 values into 60 bins (JS) | 11.5 ms |
  | Draw that 60-bar histogram as SVG | 80 ms first paint (incl. ~33 ms of frames) |
  | Naive alternative: 100,000 SVG nodes, one per value | 490 ms |
  | Fan chart: 200 example paths × 30 years as ONE `<path>` | 40 ms |
  | Crosshair hover, per frame | ~18 ms (frame-bound) |
  | Toggling 200 example paths on the results page (React, real component) | 38 ms |

  So the rule is: bin before drawing, and draw many lines as one path element.
- Full control over accessibility: every chart is focusable, steps through values with the arrow
  keys, announces the focused value through a live region, has a written summary, and has a
  "Show the numbers as a table" twin.

Colors come from the validated dataviz reference palette (blue/orange/aqua for portfolios;
a single blue ramp for the fan bands; orange for the goal and the shortfall region). Light and
dark steps were each validated against their own surface (CVD ΔE ≥ 9.2 adjacent, both modes).
Aqua sits below 3:1 on the light surface, so portfolio identity is always backed by a text label.

## Copy rules

UI strings follow `risks_and_compliance.md` §3: no "you should", "we recommend", "best" or
"guaranteed"; results say "under these assumptions"; every interval says it covers simulation
error only; the educational disclaimer is on every results view. `src/ui/__tests__/` renders each
page and fails if a forbidden phrase appears.

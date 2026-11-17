# Monte Carlo Investment Risk Tool (working name "RiskLens")

An in-browser tool that runs at least 100,000 Monte Carlo scenarios in a few seconds to show how likely an investment plan is to reach its goal, how bad it could get, and how reliable that answer is. Every result carries a confidence interval, the model used, the data source and a reproducible fingerprint.

**Status:** iteration 3 in progress: four return models (lognormal, Student-t, historical bootstrap, historical replay), a generated validation report, and a security test suite. The current work adds an answer-first results page, sensitivity levers, a three-step beginner flow and calibration validation. See [SAVEPOINT.md](SAVEPOINT.md) and [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md) for project status.

<!-- Replace OWNER/REPO after the owner creates and pushes the GitHub repository. -->
[![CI](https://github.com/OWNER/REPO/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/REPO/actions/workflows/ci.yml)

## Architecture

```mermaid
flowchart LR
  User[User's browser] --> UI[React + TypeScript UI]
  UI --> Sim[Simulation coordinator]
  Sim --> Workers[Web Workers]
  Workers --> Wasm[Rust Monte Carlo engine<br/>WebAssembly]
  UI --> Data[Bundled snapshots + presets<br/>CSV uploads stay in browser]
  Sim --> Report[Validation report JSON]
  Data --> Static[Static Cloudflare Pages site]
  UI --> Static
```

The site is static: simulation, CSV parsing and saved scenarios run in the browser. The engine uses deterministic per-batch seeds, so results are reproducible across worker counts. See [DEPLOY.md](DEPLOY.md) for the prepared Cloudflare Pages setup.

### Engine performance baseline

The last complete WASM benchmark (engine 0.2.0, before iteration 3's parameter-uncertainty update) ran 100,000 paths over 30 years and 3 assets in single-threaded Node/V8 on Windows x64:

| Model | Time |
|---|---:|
| Lognormal | 1.93 s |
| Stationary bootstrap | 1.06 s |
| Student-t | 3.05 s |
| Historical replay | 1.6 ms for 241 windows |

These are baseline engine timings, not a browser-device promise. The current iteration 3 validation report records the native benchmark separately; a fresh WASM benchmark is pending the wasm-bindgen tool needed to rebuild the browser package.

## How to run

### Prerequisites

| Tool | Version used | Needed for |
|---|---|---|
| Node.js | 24 | the app (`app/`), the validation scripts |
| Rust (rustup) | 1.100.0, target `wasm32-unknown-unknown` | the engine (`engine/`) |
| wasm-pack | 0.15.1 (`cargo install wasm-pack --version 0.15.1 --locked`) | building the engine for the browser |
| Python | 3.10 | the reference implementation (`reference/`), the data pipeline, the pipeline security tests |
| bash | Git Bash on Windows | the scripts in `scripts/` |
| Edge or Chrome | any recent | the end-to-end test |

On Windows (Git Bash), put cargo on the path first: `export PATH="$HOME/.cargo/bin:$PATH"`.

```bash
# 0. One-time setup
cd app && npm ci && cd ..
python -m venv reference/.venv
reference/.venv/Scripts/python -m pip install -r reference/requirements.txt   # Linux/macOS: reference/.venv/bin/python

# 1. Build the engine (Rust -> wasm into app/src/engine-pkg/, archived copy + hash in app/public/engine/)
bash scripts/build-engine.sh            # or: cd app && npm run build:engine

# 2. Run the app
cd app && npm run dev                   # http://localhost:5173 ; production build: npm run build && npm run preview

# 3. Tests
cd engine && cargo test --release && cargo clippy --all-targets -- -D warnings && cd ..
cd app && npm run typecheck && npm test && cd ..     # npm test builds the engine first if it is missing
cd data-pipeline && python -m pytest -q && cd ..
cd reference && .venv/Scripts/python -m pytest -q && cd ..   # V11 cross-implementation (needs cargo on PATH)

# 4. Validation report (cargo V1-V13, reference V11, wasm golden, V8 coverage, benchmarks, calibration)
bash scripts/validate.sh                # writes app/public/validation/report.json, shown on the Validation page

# 5. Security tests
cd app && npx vitest run src/security && npm audit --audit-level=high && cd ..
python -m pytest -q security/test_pipeline_security.py
node scripts/wasm-hashes.mjs check      # archived engine binaries match app/public/engine/SHA256SUMS

# 6. Full-app end-to-end test (production build in headless Edge/Chrome)
cd app && npm run e2e                   # browser path: node e2e/run-e2e.mjs "<path to msedge/chrome>"
```

CI (`.github/workflows/ci.yml`) runs all of the above on Ubuntu, plus `cargo audit`. Details:
[app/README.md](app/README.md), [engine/README.md](engine/README.md),
[data-pipeline/README.md](data-pipeline/README.md), [security/README.md](security/README.md).
Rebuilding the bundled data needs network access: `cd data-pipeline && python build.py all`
(downloads are checked against pinned SHA-256 hashes; see the data-pipeline README).

## Documentation

| File | Contents |
|---|---|
| [monte_carlo_research.md](monte_carlo_research.md) | Research: what Monte Carlo is, history, methods, applications, recent papers, competitors, market evidence, finance and engineering findings, sources |
| [product_vision.md](product_vision.md) | Problem, users, user story, website pages, templates, design principles, differentiation, success measures |
| [architectural_design.md](architectural_design.md) | Quality goals, system and container views, 17 architecture decision records, verification log, components, data contracts, run sequence, repository layout, testing, deployment, security |
| [methodology.md](methodology.md) | Simulation loop, return models, variance reduction, statistics and confidence intervals, validation suite, parameter estimation, calibration backtest, citation policy |
| [data_sources.md](data_sources.md) | Required data, candidate sources (unverified), snapshot format, data pipeline |
| [roadmap.md](roadmap.md) | Phased build plan with checklists and decision points |
| [risks_and_compliance.md](risks_and_compliance.md) | Regulatory position, wording rules, risk register |
| [career_strategy.md](career_strategy.md) | CV and LinkedIn strategy, learning path, alternatives considered |
| [open_questions.md](open_questions.md) | Decisions needed, technical experiments, research follow-ups |
| [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) | Iteration scope, ownership, contract and integration log |
| [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md) | Verification results and open risks per iteration |
| [SECURITY_REVIEW.md](SECURITY_REVIEW.md) | Threat model, security findings and their status |
| [CEO_REVIEW.md](CEO_REVIEW.md) | Product review (input for iteration 3) |
| [SAVEPOINT.md](SAVEPOINT.md) | Where work stands and what comes next |
| [DEPLOY.md](DEPLOY.md) | Cloudflare Pages setup and post-deploy checks |

## Reading order

1. [product_vision.md](product_vision.md) for what is being built and why.
2. [architectural_design.md](architectural_design.md) for how.
3. [methodology.md](methodology.md) for the math.
4. [open_questions.md](open_questions.md) for what still needs deciding.

## Key decisions at a glance

- All computation runs in the browser; the site is static files only (ADR-001).
- Engine in Rust compiled to WebAssembly (ADR-002), run in independent Web Workers without shared memory (ADR-003).
- Deterministic per-batch seeding: identical results for any number of workers (ADR-004).
- Several return models shown side by side, with a model agreement panel (ADR-008).
- Every result is reproducible from a fingerprint and names its data source (ADR-011).
- Educational framing; no advice wording until a legal review is done (ADR-014).
- Works for any market: users enter assumptions or upload their own data, processed only in the browser; only commercially licensed data is bundled (ADR-010, ADR-015, ADR-016, ADR-017).

## Decisions so far

- Target user: individual investors, in any market.
- Aim: a real product that also serves as a CV project.
- Open: launch country (decides the legal review), name, hosting, code license. See [open_questions.md](open_questions.md).

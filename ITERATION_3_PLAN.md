# Iteration 3 Plan

*Decided with the owner on 2026-11-18, from CEO_REVIEW.md and the iteration-2 calibration finding.*

## Decisions
| Topic | Decision |
|---|---|
| Scope | All four: answer-first results page (P2), "What changes the answer" levers + then share links (P4), beginner input path with cautious/middle/hopeful ranges and a 3-step wizard with "Advanced" folded (P3, §8), fix too-narrow ranges (calibration: 90% band held only ~67% of outcomes on 1962–2025 data) |
| Models | **Frozen at four** (lognormal, Student-t, bootstrap, replay). No regime-switching/GARCH. Beginners get models chosen automatically; replay shown as a separate stress-test section |
| Public demo data | Bundled history as default, clearly labelled "non-commercial demonstration, development-only data" |
| Publishing | Prepare everything (deploy config with security headers, instructions); the owner creates the GitHub repo and pushes |

## Order
1. Publishing preparation (deploy config, headers, README badge placeholders, step-by-step guide).
2. Answer-first results page.
3. "What changes the answer" levers.
4. Beginner input path + simplified wizard.
5. Calibration fix, re-checked in the validation report.
6. Share links (fragment-only), after a security check.
7. Owner: 5 usability sessions + 1-hour competitor check (CEO review P6).

## CEO review ledger (gstack /plan-ceo-review, 2026-11-18)

Mode: **SCOPE REDUCTION** (D1, owner answer). /office-hours skipped (D2). gstack upgrade deferred (D3).

| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| CORE-1 publishing (main) | CEO_REVIEW P1; landscape: deploy + case study | in plan | keep | approved | owner 2026-11-18 'Yes, prepare it'; retained under SCOPE REDUCTION |
| CORE-2 answer-first results (frontend) | CEO_REVIEW P2 | in plan | keep | approved | owner 2026-11-18 iteration-3 scope answer; retained |
| CORE-3 calibration fix (backend) | report.json calibration 65–67% coverage on 1962–2025 | in plan | keep | approved | owner 2026-11-18 iteration-3 scope answer; retained |
| DEF-1 levers "what changes the answer" (frontend+sim) | CEO_REVIEW P4 | in plan | keep | approved | D4 'Keep in scope' |
| DEF-2 beginner input path + 3-step wizard (frontend) | CEO_REVIEW P3, §8 | in plan | keep | approved | D5 'Keep in scope' |
| DEF-3 share links (frontend+security) | CEO_REVIEW P4 | in plan | deferred | deferred | D6 'Defer to TODOS.md' |

### NOT in scope
- Share links: deferred (D6) — the launch links to the site, not to user results; needs its own privacy/security review. See TODOS.md.
- More return models: frozen at four (owner decision 2026-11-18).

### Review-section decisions
| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| D7 CORE-3 approach (backend) | report.json calibration 65–67% (1962) / 92–95% (1926) | — | default snapshot → 1926–2025 AND parameter uncertainty (re-draw mean returns per path from estimation error); new validation case passes only if 90% bands cover 85–95% on both snapshots | approved | D7 "Both + 85–95% pass line" |
| D8 DEF-2 preset source (frontend+data) | CEO_REVIEW P3 | — | cautious/middle/hopeful derived from the bundled 1926–2025 snapshot (low/typical/high outcomes), method documented in methodology.md, US-only basis disclosed in UI | approved | D8 "Derive from bundled history" |
| D9 CORE-1 host (main) | SEC-01 needs real headers | — | Cloudflare Pages using dist/_headers; owner creates accounts; post-deploy e2e against live URL | approved | D9 "Cloudflare Pages" |

### Implementation requirements found in review (Sections 1–11)
- Levers: reuse `simulation.run` at 10,000 paths; tag every run with a run id and drop stale results; cancel on input change; per-lever "couldn't compute" state; re-measure total time (estimate < 1 s for 8 re-runs).
- Beginner presets produce a normal `assumptions` DataSource (no new data type).
- Results page order: headline + 100 dots → 3 plain cards → levers → fan chart → "Show details"; max one warning above the fold; answer visible on the first screen at 390 px; designed loading/empty/error/partial states.
- Tests: e2e extended for the 3-step beginner flow and levers; unit tests for stale lever results and preset derivation; calibration validation case with the D7 pass line.
- Deploy: post-deploy e2e run against the live URL (framing check must pass).
- After build: run `/plan-design-review` then `/design-review` on the live site.

## Completion Summary
- **Mode:** SCOPE REDUCTION. **Depth:** strategy and scope.
- **Accepted scope (5):** CORE-1 publishing on Cloudflare Pages (D9); CORE-2 answer-first results page; CORE-3 calibration fix with a public 85–95% pass line (D7); DEF-1 "what changes the answer" levers (D4); DEF-2 beginner path with presets derived from bundled history (D5, D8).
- **Deferred (1):** share links → TODOS.md (D6). **Cut:** more return models (owner, frozen at four).
- **Why this scope fits the goal:** engineers get a public validation report that admits a flaw and fixes it against a stated pass line; product managers get a 3-step beginner flow and levers; CEOs get a live link with a one-line answer.
- **Critical gaps found:** 0. **Warnings:** 4 (lever stale-result race, per-lever failure state, undocumented-preset risk, headers on host) — each addressed by an approved requirement above.
- **Outside voice:** unavailable. Sending the plan to Codex was blocked by the host's permission policy; no native replacement credited.
- **Reality rows:** premise-table pass (calibration numbers from app/public/validation/report.json); already-done pass (single commit 1947854, no remote); surface-check n/a (no new CLI); binding-decisions pass (models frozen, licence deferred, owner name kept); numbers [measured: report.json, INTEGRATION_REPORT.md] for calibration and 0.96 s run, [estimated] for lever time and effort; deferred-asks pass (no linked issue); pr-count n/a (no remote yet).

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | DONE (interactive, SCOPE REDUCTION) | 9 decisions (D1–D9), 0 critical gaps, 4 warnings resolved by requirements |
| Outside Review | default-on | Independent 2nd opinion | 0 | UNAVAILABLE (blocked by host permission policy) | n/a |
| Eng Review | `/autoplan` | Architecture & tests | 0 | NOT RUN | n/a |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | RECOMMENDED after build | n/a |

- **OUTSIDE COVERAGE:** none; external send to Codex blocked by permission policy.
- **VERDICT:** CEO review complete; scope agreed for iteration 3.

NO UNRESOLVED DECISIONS

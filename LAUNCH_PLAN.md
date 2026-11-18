# Launch Plan (iteration 4): ship RiskLens

*gstack `/plan-ceo-review`, 2026-11-18. Mode: **HOLD SCOPE** (owner answer, this session). Input: iteration 3 verified (INTEGRATION_REPORT.md "Verification pass", commit 7c9a9ff). Goal: a credible repo and a working, locally served production site for the LinkedIn/CV launch, as fast as possible. Public hosting is deferred by the owner.*

## 0A. Premise
The engine, UI and proof are built and verified. The gap is visibility: no remote and no one-command way to show the production site. The plan targets that directly. Prior owner decisions stay fixed: models frozen at four; no LICENSE; public demo labelled "non-commercial demonstration, development-only data" (ITERATION_3_PLAN.md:10, label in `app/src/ui/lib/notes.ts:21`); Cloudflare Pages remains the future host (D9); repo private (owner, this session); calibration C1/C2 reported honestly.

## 0B. Existing code leverage
| Sub-problem | Reuse |
|---|---|
| Build + test gate | `.github/workflows/ci.yml` (builds wasm, runs every suite) |
| Security headers | `dist/_headers` emitted by the build |
| Local static server with headers | the server inside `app/e2e/run-e2e.mjs:64-95` (extract, do not duplicate) |
| Live/URL verification | `app/e2e/run-e2e.mjs <url>` |
| Pitch | `README.md`, `career_strategy.md` |

**Finding (blocker, now deferred):** `DEPLOY.md` uses Cloudflare's git build; `app/src/engine-pkg/` is gitignored, so `app/scripts/ensure-engine.mjs:13-26` runs `scripts/build-engine.sh`, which needs Rust + wasm-pack that Cloudflare's image lacks. The first git-build deploy would fail. Recorded in TODOS.md with the recommended fix (CI builds, then uploads).

REALITY: premise-table pass unverified=0 (claims cite report.json / files above) `app/public/validation/report.json:1`
REALITY: already-done pass (no remote; `git log` shows no launch work) `INTEGRATION_REPORT.md:1`
REALITY: surface-check pass (`npm run e2e`, `npm audit --json`, `node --test` exist) `app/package.json:1`
REALITY: binding-decisions pass (models 4, no LICENSE, demo label, D9, private repo) `ITERATION_3_PLAN.md:10`
REALITY: numbers pass [measured: INTEGRATION_REPORT.md verification pass] 30/2 report, 36/36 e2e, FCP 200 ms `INTEGRATION_REPORT.md:1`
REALITY: deferred-asks pass (no linked issue) `TODOS.md:1`
REALITY: pr-count n/a (no remote yet; direct push to main by owner request) `LAUNCH_PLAN.md:1`

## 0C. Dream state
```
  CURRENT                        THIS PLAN                          12-MONTH IDEAL
  verified local build,   --->   private repo + green CI,     --->  licensed data, public repo,
  no remote, no easy demo        `npm run serve` prod demo with      public site with live e2e,
                                 headers, README pitch, lever        share links, more markets,
                                 timing, launch post draft           legal review done
```

## Scope (HOLD)
| ID | Item | Owner | Done when |
|---|---|---|---|
| L1 | Push to private GitHub repo `Monte_Carlo_Service` | owner creates the empty repo; Claude pushes | `git push` succeeds with full history |
| L2 | Local production serve: `npm run serve` serves `app/dist` on 127.0.0.1 with `_headers` applied | Claude | e2e passes using the shared server; manual open works |
| L3 | CI green: audit gate with a narrow, expiring allowlist (R2) | Claude | `node scripts/audit-check.mjs` passes now, fails on any other high/critical advisory, fails on expiry |
| L5 | README pitch | Claude | fresh WASM benchmark, `npm run serve` instructions, honest calibration note, real repo badge path |
| L6 | Lever timing | Claude | e2e records time to all 8 levers done; number in INTEGRATION_REPORT.md |
| L7 | Design review on the local site | owner runs `/design-review` | findings fixed or logged |
| L8 | LinkedIn post + CV bullet draft | Claude | draft in `career_strategy.md` for owner edit |
| ~~L4~~ | Live checks / SEC-01 | deferred | TODOS.md |

## Decision ledger
| ID and owner | Contract and evidence | Current | Proposed | Status | Exact approval and scope |
|---|---|---|---|---|---|
| R1 deploy route (owner) | D9; blocker in 0B | Local first: L2 serve script; public deploy, L4, SEC-01 deferred to TODOS.md | — | approved (owner override of A/B/C) | D1 answer 2026-11-18: "I want to deploy this project locally for beginning… I don't add any API Key" |
| R2 SEC-14 (owner) | SECURITY_REVIEW.md §8; ci.yml:70; `ci.test.ts:39-42` | Narrow exception: allowlist names GHSA-fc5q-39xc-vjpf, package picomatch, reason, expiry 2027-02-16 (the question said 02-18; 02-16 keeps the 90-day cap); every other high/critical advisory fails; expired entry fails; `ci.test.ts` updated to assert the checker runs | — | approved | D2 answer 2026-11-18: "A) Narrow exception (recommended)" |

Approval readiness: PASS (R1 → D1 answer; R2 → D2 answer; mode → owner answer, not a remedy approval).

## Review sections

### Section 1: Architecture
```
  developer ──git push──> GitHub (private) ──> CI: audit-check ─> cargo/vitest/pytest ─> build ─> e2e(local)
                                                    │
                                     security/audit-allowlist.json (1 entry, expires)
  owner laptop: npm run build ─> app/dist (+_headers) ─> app/scripts/serve.mjs ─┐
                                                           app/e2e/run-e2e.mjs ─┴─> app/scripts/static-server.mjs (shared)
```
- New coupling: e2e and serve share one static-server module (justified: same header semantics must be tested and demoed).
- Server binds 127.0.0.1 only; no new network surface. Rollback: `git revert`, local only, under a minute.
- Value test: the audit allowlist is consumed by CI on every run and retires on its expiry date or when upstream ships a fix.
Findings: 1 (deploy blocker, deferred under R1).

### Section 2: Error & Rescue Map
```
  CODEPATH                    | WHAT CAN GO WRONG              | HANDLING                         | USER SEES
  serve.mjs                   | dist missing                   | exit 2 with build hint           | "run npm run build first"
                              | port in use (EADDRINUSE)       | exit 1 naming port + E2E/SERVE_PORT | clear message
  static-server.mjs           | path traversal / _headers      | 404                              | not found
                              | file read error                | 500 text                         | error text
  audit-check.mjs             | npm audit cannot reach registry| fail closed (exit 1)             | "audit could not run"
                              | malformed / unexpected JSON    | fail closed (exit 1)             | parse error
                              | new high/critical advisory     | exit 1 listing it                | advisory id + package
                              | allowlist entry expired        | exit 1                           | "expired on <date>"
                              | allowlist entry unused         | warning, pass                    | "stale entry, remove"
```
GAPS: 0 once these are implemented and tested.

### Section 3: Security & threat model
| Threat | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Allowlist grows into a blanket audit bypass | Med | High | exact GHSA id + package + reason + expiry ≤ 90 days; unit tests reject wildcards, missing fields, expiry > 90 days |
| Audit outage silently passes CI | Low | High | fail closed on any npm error or bad JSON |
| Local server exposed on LAN | Low | Low | bind 127.0.0.1 only |
| Secrets pushed to GitHub | Low | High | pre-push scan done (no tokens, no user paths); repo private |
| Dev-only data redistributed | Low | Med | repo private; public deploy deferred |
Findings: 2 (allowlist creep, fail-open), both mitigated in L3.

### Section 4: Data flow & edge cases
```
  npm audit --json ─> parse ─> collect advisory objects from vulnerabilities[*].via (skip transitive strings)
     │ npm error/no JSON → FAIL       │ bad shape → FAIL
     └─> severity high|critical ? ─> in allowlist (id+package) and not expired ? ─> pass : FAIL
```
Edge cases: empty vulnerabilities → pass; low/moderate → ignored (matches `--audit-level=high`); same advisory via several packages → each package must be allowlisted. No async shared state. UI interactions unchanged (Section 11).

### Section 5: Code quality
Extract the server from `run-e2e.mjs` rather than copy it. Keep audit-check dependency-free (Node built-ins). No method over 5 branches planned. Findings: 1 (duplication avoided by extraction).

### Section 6: Tests
| New thing | Test | Happy | Failure | Edge |
|---|---|---|---|---|
| audit-check | `node --test scripts/audit-check.test.mjs` (unit, fixtures) | allowlisted advisory passes | new high fails; expired fails; npm error fails; bad JSON fails | low severity ignored; stale entry warns; >90-day expiry rejected |
| static-server | e2e (system) | all 36 checks | traversal → 404 covered by server rule | `_headers` excluded |
| serve.mjs | manual smoke + e2e module reuse | page loads | dist missing | port busy |
| CI wiring | `app/src/security/ci.test.ts` | asserts audit-check runs | — | still asserts signatures + cargo audit |
| lever timing | e2e records ms | number printed | levers fail → existing check fails | — |
no_claim: audit-check unit tests use recorded npm JSON fixtures, not the live registry; the live run in CI covers that.
Gaps: 0.

### Section 7: Performance
Lever panel time is unmeasured (L6). Static server reads files per request (fine locally). Findings: 1 (measure levers).

### Section 8: Observability
Local tool: the audit checker prints each allowlisted advisory with days to expiry, so the exception stays visible on every CI run. No runtime telemetry (static site, by design). Findings: 0 beyond L3 output.

### Section 9: Deployment & rollout
Local only. Rollout: push → CI. Rollback: `git revert` / reset to 7c9a9ff. Public deploy deferred (TODOS.md). Findings: 1 (DEPLOY.md describes a route that would fail; mark it deferred and correct it).

### Section 10: Long-term trajectory
Debt: one allowlist entry with an expiry (forces revisit). Reversibility 5/5. DEPLOY.md correction keeps the future path honest. Findings: 1 (expiry debt, intentional).

### Section 11: Design & UX
UI is unchanged by this plan. L7 runs `/design-review` against `npm run serve` (390 px and 1280 px) after implementation. Findings: 0 new; recommend `/design-review`.

## NOT in scope
- Public Cloudflare deployment, live-URL e2e, SEC-01 closure: **deferred** (D1 answer). TODOS.md.
- Share links: deferred earlier (D6), unchanged.
- Calibration model changes: not in scope; C1/C2 stay an honest fail (D7, no tuning).

## What already exists
CI pipeline, `_headers`, e2e harness with URL mode, demo-data label, README architecture diagram, DEPLOY.md draft. All reused.

## Dream state delta
After this plan: code on GitHub with green CI and a one-command production demo. Still missing for the ideal: public hosting, data licensing, public repo.

## Error & Rescue Registry
See Section 2 table (9 rows, 0 critical gaps).

## Failure Modes Registry
```
  CODEPATH         | FAILURE MODE            | RESCUED? | TEST? | USER SEES?      | LOGGED?
  audit-check      | registry unreachable    | Y (fail) | Y     | error message   | CI log
  audit-check      | new high advisory       | Y (fail) | Y     | advisory listed | CI log
  audit-check      | expired allowlist       | Y (fail) | Y     | expiry message  | CI log
  serve            | port busy               | Y        | manual| message         | stderr
  serve            | dist missing            | Y        | manual| build hint      | stderr
```
Critical gaps: 0.

## Implementation Tasks
- [ ] **T1 (P1, human: ~15min / CC: ~2min)** — repo — owner creates empty private repo `Monte_Carlo_Service`; Claude adds remote and pushes
  - Surfaced by: L1
  - Verify: `git push -u origin main` succeeds; `git ls-remote origin` shows 7c9a9ff+
- [ ] **T2 (P1, human: ~2h / CC: ~10min)** — security/CI — `scripts/audit-check.mjs` + `security/audit-allowlist.json` + tests; wire into ci.yml; update `ci.test.ts`
  - Surfaced by: Section 3, R2
  - Files: scripts/audit-check.mjs, scripts/audit-check.test.mjs, security/audit-allowlist.json, .github/workflows/ci.yml, app/src/security/ci.test.ts, SECURITY_REVIEW.md
  - Verify: `node --test scripts/audit-check.test.mjs`; `node scripts/audit-check.mjs` exit 0; vitest ci.test.ts
- [ ] **T3 (P1, human: ~1h / CC: ~8min)** — app — extract static server; add `npm run serve`
  - Surfaced by: Section 1/5, R1
  - Files: app/scripts/static-server.mjs, app/scripts/serve.mjs, app/e2e/run-e2e.mjs, app/package.json
  - Verify: `npm run e2e` 36/36+; `npm run serve` opens
- [ ] **T4 (P2, human: ~30min / CC: ~5min)** — e2e — record lever completion time
  - Surfaced by: Section 7
  - Files: app/e2e/run-e2e.mjs, INTEGRATION_REPORT.md
  - Verify: e2e prints lever ms
- [ ] **T5 (P2, human: ~2h / CC: ~10min)** — docs — README pitch (fresh WASM benchmark, serve, calibration note), DEPLOY.md deferred note, TODOS.md
  - Surfaced by: L5, Section 9
  - Files: README.md, DEPLOY.md, TODOS.md
  - Verify: benchmark numbers come from a fresh run
- [ ] **T6 (P2, human: ~1h / CC: ~5min)** — launch — LinkedIn post + CV bullet draft
  - Surfaced by: L8
  - Files: career_strategy.md
  - Verify: wording rules (no advice language), numbers match INTEGRATION_REPORT.md
- [ ] **T7 (P3, owner)** — design — run `/design-review` on `npm run serve`
  - Surfaced by: Section 11

## Completion Summary
```
  +====================================================================+
  |            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
  +====================================================================+
  | Mode selected        | HOLD SCOPE                                  |
  | System Audit         | Cloudflare git build would fail (no Rust);  |
  |                      | CI audit red (SEC-14); all else verified    |
  | Step 0               | HOLD; R1 local-first (owner); R2 narrow     |
  |                      | expiring audit exception                    |
  | Section 1  (Arch)    | 1 issue found                               |
  | Section 2  (Errors)  | 9 error paths mapped, 0 GAPS                |
  | Section 3  (Security)| 2 issues found, 0 High unmitigated          |
  | Section 4  (Data/UX) | 4 edge cases mapped, 0 unhandled            |
  | Section 5  (Quality) | 1 issue found                               |
  | Section 6  (Tests)   | Diagram produced, 0 gaps                    |
  | Section 7  (Perf)    | 1 issue found                               |
  | Section 8  (Observ)  | 0 gaps found                                |
  | Section 9  (Deploy)  | 1 risk flagged                              |
  | Section 10 (Future)  | Reversibility: 5/5, debt items: 1           |
  | Section 11 (Design)  | 0 issues (UI unchanged; /design-review next)|
  +--------------------------------------------------------------------+
  | NOT in scope         | written (3 items)                           |
  | What already exists  | written                                     |
  | Dream state delta    | written                                     |
  | Error/rescue registry| 9 rows, 0 CRITICAL GAPS                     |
  | Failure modes        | 5 total, 0 CRITICAL GAPS                    |
  | TODOS.md updates     | 1 item (public deploy, owner-deferred)      |
  | Scope proposals      | 0 proposed, 0 accepted (HOLD)               |
  | CEO plan             | skipped by mode                             |
  | Outside voice        | codex: skipped (owner approval required to  |
  |                      | send repo content, AGENTS.md)               |
  | Lake Score           | N/A                                         |
  | Diagrams produced    | 4 (architecture, error, data flow, dream)   |
  | Stale diagrams found | 0                                           |
  | Unresolved decisions | 0                                           |
  | Reality rows         | 7/7 rows, 0 unverified                      |
  +====================================================================+
```

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 2 | CLEAR | mode: HOLD_SCOPE, 0 critical gaps |
| Outside Review | codex (`/plan-ceo-review` outside voice) | Independent 2nd opinion | 2 | skipped | owner approval required to send repository content (AGENTS.md); no completed external review |
| Eng Review | `/autoplan` | Architecture & tests (required) | 0 | not run | — |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | not run | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | not run | — |

- **OUTSIDE COVERAGE:** codex, plan-review phase, skipped this run (owner approval required, AGENTS.md); previous run unavailable (host permission policy). No completed external review.
- **VERDICT:** CEO CLEARED — ready to implement; eng review required (small infra scope, covered by tests in T2/T3).

NO UNRESOLVED DECISIONS

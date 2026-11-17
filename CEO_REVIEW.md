# CEO Review: RiskLens (end of iteration 2)

*Reviewer: CEO agent, 2026-11-17. Method: gstack `plan-ceo-review`, run without a live owner. Where the method asks the owner a question, the assumption made is written down and marked **[Assumption]**. Review only: no code was run or changed. `app/src/sim/` was mid-change (Student-t and replay), so model internals were not judged.*

**Evidence used:** README.md, product_vision.md, ITERATION_2_BACKLOG.md, DEVELOPMENT_PLAN.md, INTEGRATION_REPORT.md, risks_and_compliance.md, data_sources.md, career_strategy.md, app/README.md, `app/src/ui/` (pages, results, wizard), `app/public/data/manifest.json`, `git log`, and 12 iteration-2 screenshots (`shots-it2/`) plus iteration-1 screenshots (`shots/`).

**Review settings [Assumption]:** depth = strategy and priorities (not implementation design); mode = **Selective expansion** (keep the core, harden it, pick a few additions). Every scope change below is a *recommendation* waiting for the owner's yes or no.

---

## 1. Verdict

**Strong engine, honest product, not yet visible to anyone, and too heavy for a beginner.**

The engineering is well above a typical portfolio project: deterministic parallel simulation, a planned 13-case validation suite with a separate Python reference, 205 UI tests, a strict privacy model, and wording rules enforced by tests. The product thinking (show the range, show how sure the answer is, never advise) is right for the target user.

But two things stop it from doing its job, as a product or as a CV piece:

1. **Nobody can see it.** The repository has no commits and no remote, there is no live URL, and the Validation page, which is the main proof that the numbers are right, says "No report published with this build".
2. **The results page buries the answer.** A beginner sees five amber warnings before the headline number, then a 7,300-pixel page.

Recommendation for iteration 3: **stop adding models. Ship, publish the proof, and make the first screen of results simple.** Then put the product in front of 5 real people.

---

## 2. Premise check (method step 0A)

| Question | Answer |
|---|---|
| Real problem | People decide from one projected number and do not see the spread of outcomes or how likely the goal is. Real and well documented (product_vision §2). |
| Does the product solve it directly? | Yes. The headline ("62.2% of simulated paths reach €150,000 within 15 years, under these assumptions") plus the 100-dot grid is exactly the right answer to the right question. |
| Target user fit | Partly. The promise is "any market, beginners included". The reality is a US-only bundled dataset, and an "own assumptions" path that asks a beginner for expected return and volatility, numbers a beginner does not have. |
| Cost of doing nothing more | For the CV: an impressive project that no recruiter can open. For the product: no evidence that a single user understands or wants it. |
| Proxy risk | Engineering depth (more models, more validation cases) is being used as a stand-in for user value. Model 3 and 4 were added before anyone outside the team tried model 1. |

## 3. Where this is heading (method step 0C)

```
  TODAY                          ITERATION 3 (recommended)            12-MONTH IDEAL
  Local build only, no commits   Public repo with history, live URL   Trusted free tool people share:
  4 models, validation unpub.    CI publishes validation report       "check your plan in 2 minutes"
  Results: warnings first,       Results: answer first, details on    Levers ("what changes the
  7,300 px page                  demand; "what changes the answer"    answer"), share links, report
  No user evidence               5 usability sessions done            Usage numbers, write-up, posts
```

Iteration 2 moved toward the ideal on rigor (Student-t, replay, month-end data, licence display) but not on reach or simplicity.

---

## 4. Top strengths

1. **Honest by construction.** Every result carries "under these assumptions", a simulation range, and the educational disclaimer; `src/ui/__tests__/wording.test.ts` fails the build on "you should", "we recommend", "best", "guaranteed". Few tools do this, and it is the differentiator the vision promises.
2. **Reproducible, verifiable engine.** Per-batch seeding gives bit-identical results for 1 and 11 workers; 100,000 paths in 1,211 ms in headless Edge (INTEGRATION_REPORT). Wasm golden tests, a Python reference (V11), exact binomial quantile intervals. This is what engineers check first.
3. **Beginner explanations exist and are good.** "What am I looking at?" explains each band in plain words ("Half of the simulated futures end above it and half below. It is a typical outcome, not 'nothing changes'"). The 100-dot grid ("62 reach the goal, 38 fall short") is the best single element in the app: it uses counts, which non-experts read correctly.
4. **Accessibility and craft.** Hand-written SVG charts that are keyboard-navigable, announce values, and have "Show the numbers as a table"; validated colour palette; works at 390 px; reduced-motion respected. The landing hero is now drawn in one pass (backlog A1 fixed).
5. **Privacy and security posture.** Static site, no tracking, no cookies, CSP with no third-party origins, data never leaves the browser. Easy to explain and easy to trust.
6. **Data honesty.** Development-only licence shown as a badge and a notice in the wizard and on the assumptions card; the monthly-average data problem from iteration 1 was replaced with month-end data.

---

## 5. Top problems (ranked)

### P1. Nothing is public, so none of the work counts yet. CRITICAL
**Evidence:** `git log` → "your current branch 'main' does not have any commits yet"; no `git remote`; no `.github/` folder; `app/public/validation/` does not exist; Validation page screenshot shows "No report published with this build". career_strategy §2 lists "Live demo link", "Tests and CI", "published error table" as what engineers look for: none of them exists yet.
**Why it matters:** For the CV goal this is the whole ballgame. A recruiter cannot see a local folder. A commit history built over weeks is itself evidence of how the owner works; one giant first commit later is weaker.
**Action:** Commit now (small, meaningful commits from here on), create the remote, add CI that runs the tests and writes `validation/report.json`, and deploy the static site. Make the Validation page render real numbers before any new feature.

### P2. Results page: warnings before the answer, and too long. CRITICAL for beginners
**Evidence:** `results-1280.png` is 7,318 px tall. Five amber warning boxes sit above the headline (parameter estimation, inflation method, "not the S&P 500", "ends September 2025 because of the shutdown", bootstrap block length "Politis & White 2004 with the Patton, Politis & White 2009 correction"). On a phone (`results-replay-390.png`) the first screen is the disclaimer plus four warnings; the result itself is not visible. The licence and source text appears three times (wizard notice, sources list, assumptions card).
**Why it matters:** When everything is a warning, nothing is. A beginner reads amber boxes as "something is wrong", and the most technical notes (block-length citations) reach the least technical users first. This hurts trust instead of building it.
**Action:** Order the page as: headline + 100-dot grid → three plain cards (typical outcome, bad case, chance of losing money) → fan chart → "Show details" for everything else. Keep at most one warning above the fold, and only for problems that change the meaning of the answer (for example "development data, demonstration only"). Move the other notes into one collapsed "Notes on this data (5)" next to the assumptions card. Put the bootstrap citation on the Methodology page only.

### P3. Beginners cannot fill in the inputs honestly. HIGH
**Evidence:** `wizard/draft.ts:85-87` defaults to 7%/16%, 3.5%/6%, 2%/1% with the notice "round placeholders… not forecasts. Replace them with numbers from a source you trust". The bundled data is US-only (manifest), so "any market" users fall back to that table. The snapshot picker offers "1962-02 to 2025-09" vs "1926-07 to 2025-09" with long paragraphs of source detail.
**Why it matters:** The product's promise is "how likely is my plan". If the input is a number the user made up, the output is confident nonsense, which risks_and_compliance §4 already rates High likelihood. A beginner will either keep the placeholders (so the results are not really theirs) or give up.
**Action:** Add an "I'm not sure" path: name the kind of asset (global stocks, bonds, cash) and pick *cautious / middle / hopeful*, each shown as a range with a sentence on where such ranges come from, and run all three (the model-agreement style already fits this). Show the bundled history only as "what happened in the US since 1962" for reference. Replace the two snapshot cards with one sentence plus a "longer history" toggle.

### P4. The most useful answer for a beginner is missing: "what would change the outcome?" HIGH
**Evidence:** The user story (product_vision §4, step 6) ends with "the monthly contribution matters more than the allocation; raising it to €500 lifts every option by about 15 points". No sensitivity view, levers, share link or report exists (grep of `src/ui/`; DEVELOPMENT_PLAN §1 out-of-scope list).
**Why it matters:** A probability alone does not help anyone decide. "Save €100 more a month or wait 3 more years and the chance goes from 62% to 78%" does, and it stays on the right side of the no-advice rule because it describes, not recommends. It is also the most shareable moment.
**Action:** Add a "What changes the answer" panel: monthly amount, years, goal and starting amount, each moved up and down, re-run at 10,000 paths for speed, shown as a simple bar or sentence per lever. Then a share link (inputs in the URL fragment, as already planned). The PDF report can wait.

### P5. Model count is growing faster than evidence. MEDIUM
**Evidence:** Options step now offers four models (lognormal, Student-t, bootstrap, replay); the backlog suggests regime-switching and GARCH next. Meanwhile the validation report is unpublished, no full-app end-to-end test exists (INTEGRATION_REPORT "Top risks" 3), and no user has been tested.
**Why it matters:** Each model adds UI choices a beginner cannot make, runtime, and validation work. Four is enough to show "the answer depends on the model", which is the point.
**Action:** Freeze at four. Pick the models automatically for beginners (for example lognormal + Student-t, plus bootstrap when history is chosen) and show replay as a separate "stress test" section, not as a checkbox among probability models. Drop regime-switching and GARCH from the plan for now.

### P6. Zero user evidence. MEDIUM
**Evidence:** product_vision §9 sets "3 of 10–15 people would use it" and "users correctly restate what '41% ± 0.3' means". No interview or usability notes exist. Competitor hands-on testing is still a roadmap task (product_vision §8: "based on search summaries").
**Action:** Before iteration 4 starts: 5 sessions of 20 minutes with non-finance people, using the live URL. Ask them to read back the headline, the "bad case" and the simulation range. Spend one hour using two free competitors and write down what they do better.

### P7. Public demo and the development-only data. MEDIUM (decision for the owner)
**Evidence:** Licensing is deferred by decision, and the bundled equity series is marked "development-only, not cleared for commercial redistribution" (Assets step notice). A public live demo serves that file to anyone.
**Action:** No licence choice is needed now. The owner only needs to decide what the *public demo* loads by default: either keep the bundled history but label the demo clearly as a non-commercial demonstration, or make "own assumptions" the default and put the history behind a toggle. Write the choice in open_questions.md.

### P8. Smaller items that a reviewer will notice
- Disclaimer appears three times on the results page (top, bottom, footer). Keep the top line and the footer.
- "Results" in the top navigation leads to an empty state before any run; "Saved" is similar. Consider hiding Results until a run exists.
- Root README still says "Status: documentation phase. No code yet." That is the first thing a visitor reads.
- Backlog leftovers (CSV wording, clippy notes, contribution-growth field, layout shift) are small; batch them.

---

## 6. Review by area (method sections 1–11, short)

| # | Area | Finding |
|---|---|---|
| 1 | Architecture | Sound for the goal: static site, wasm in workers, no shared memory, single `services.ts` switch. **Warning:** statistics still run on the main thread (~370 ms); matters once levers re-run often (P4). |
| 2 | Errors and recovery | Validation of inputs and data caveats is strong. **Owner must prove:** what the user sees when a worker or wasm load fails, or a CSV is malformed, on a real phone. No end-to-end test covers it. |
| 3 | Security | Good baseline (CSP, no third parties). The planned security review (SECURITY_REVIEW.md) should cover CSV/file names in rendered text and share-link privacy before the share link ships. |
| 4 | Data flow and edge cases | Back button and saved scenarios exist. **Unknown:** behaviour when inputs change during a run, and when a saved scenario points to a superseded snapshot (the manifest keeps them, which is right). |
| 5 | Code quality | Small, readable UI files (largest ~440 lines). No concerns at this depth. |
| 6 | Tests | Many unit tests; **critical gap:** no full-app browser test and no CI. |
| 7 | Performance | 100k paths in ~1.2 s measured on one machine. **Owner must prove:** a mid-range phone; the CV numbers should name the hardware. |
| 8 | Observability | No analytics by design (privacy). Fine. Use the usability sessions as the feedback loop, and an opt-in "was this clear?" link at most. |
| 9 | Deployment | **Critical gap:** none exists. Hash routing and relative URLs make any static host work, so this is cheap. |
| 10 | Long-term direction | Good: market-agnostic engine, versioned snapshots, fingerprints. Risk: drifting into a quant playground instead of a decision tool. |
| 11 | Design and UX | See P2, P3 and §8. Recommend running `/plan-design-review` on the results page after the restructure. |

User flow today vs. recommended:

```
TODAY:    Landing → Plan(5 steps: plan, assets[3 sources, 2 snapshots], portfolios, options[4 models, seed, paths], review)
          → Results [5 warnings → headline → glossary table → fan → histogram → drawdown → compare → models → assumptions]

PROPOSED: Landing → Plan(3 short steps: your plan, what you invest in [simple ranges], compare portfolios)
          → Results [headline + dots → 3 cards → "what changes the answer" → fan chart]
                     └─ Show details: histogram, drawdown, models, data notes, assumptions, advanced options
```

---

## 7. Scope for iteration 3

| Decision | Item | Why |
|---|---|---|
| **Add (first)** | Commits + remote + CI + live deploy + published validation report | P1. Unlocks every CV claim. |
| **Add** | Results page restructure: answer first, details on demand, one warning max above the fold | P2. Largest trust gain per hour. |
| **Add** | "What changes the answer" levers | P4. Most useful and most shareable feature. |
| **Add** | Beginner input path (cautious / middle / hopeful ranges) | P3. Makes "any market, beginners" real. |
| **Add** | Share link (fragment-only, with the existing privacy warning) | Cheap after levers; drives word of mouth. |
| **Add** | One full-app browser test in CI | INTEGRATION_REPORT top risk 3. |
| **Keep** | Four models, model agreement panel, replay as stress test | Already enough to make the point. |
| **Keep** | Validation cases already planned (V3, V5, V8, V9) | Needed for the published report; do not add more. |
| **Keep** | Security review | Do it before the share link goes live. |
| **Cut / defer** | Regime-switching, GARCH, more models | P5. |
| **Defer** | PDF report, small-business template, foreign currency, lump-sum vs monthly template | After user evidence. |
| **Defer** | More data snapshots | Current two are enough for a demo. |

---

## 8. User trust and beginner UX

**Trust (good):** the app never overclaims. Simulation range is explained as "how precise the simulation is, not how right the assumptions are", which is the single most important honesty point. Model agreement turns model error into words ("roughly 62% to 64%"). Data sources and licences are visible.

**Trust (at risk):** too many caveats, shown first, read as alarm. Trust comes from a calm answer with one-click access to the caveats, not from a wall of them. The wording for the simulation range ("between 61.6% and 62.8%") also invites false precision for a beginner; consider rounding the headline to whole percent and keeping decimals in details.

**Beginner path today:** 5 wizard steps, terms like volatility, rebalancing, seed, paths, bootstrap, block length. Several helpful explanations exist (term tooltips, "What am I looking at?"), but the beginner is asked to make expert choices before seeing any result.

**Recommended beginner path:** sensible defaults everywhere, a result within 3 steps, advanced options (seed, path count, model selection, rebalancing) folded into one "Advanced" section. "What am I looking at?" should open next to the chart it explains, not as a 12-row table above all charts.

---

## 9. CV and LinkedIn positioning

**The pitch:** "An in-browser Monte Carlo engine in Rust/WebAssembly that tells you the chance your savings plan reaches its goal, and how sure that answer is. 100,000 scenarios in about a second, bit-identical across worker counts, with a public validation report."

What will impress engineers and companies, in order:
1. **The live link plus the validation page with real numbers** (error vs. known answers, error vs. paths chart). This is the rare thing. It does not exist yet.
2. **A clean repository history and CI badge.** Shows how the owner works.
3. **One measured performance chart** (JS vs. wasm vs. workers, named hardware).
4. **Product judgment:** the no-advice wording tests, the privacy model, and the restructured beginner results page. Companies hire people who can make complex things simple; a before/after screenshot of the results page is a strong post.
5. **A short honest write-up**: "where Monte Carlo misleads you" (fat tails, bad inputs, model choice), using the model agreement panel as the example.

Avoid: claiming users or accuracy that were not measured; leading with "4 return models" (engineers care more about how you proved one is right); calling it "risk prediction".

---

## 10. Prioritized action list

1. Make the first commit today, then commit in small steps; create the remote; fix the root README status line.
2. Add CI: tests, validation suite → `report.json`, build; render the report on the Validation page.
3. Deploy the static site; owner decides what data the public demo loads by default (P7).
4. Restructure the results page: answer first, one warning max, details folded.
5. Add "What changes the answer" levers.
6. Add the beginner input path and fold advanced options.
7. Add one full-app browser test; run the security review; then add share links.
8. Run 5 usability sessions and a 1-hour competitor check; write the findings into the iteration 4 backlog.
9. Publish: README with benchmarks and diagram, 60–90 s video, first LinkedIn post.
10. Freeze models at four; move regime-switching and GARCH to "not now".

---

## NOT in scope (this review)
Choosing a code licence or commercial data licences (deferred by the owner); legal review (needed only before a public commercial launch); implementation design of any feature above.

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 1 | DONE_WITH_CONCERNS (non-interactive; owner decisions pending) | 8 problems (2 critical, 2 high, 3 medium, 1 minor group) |
| Outside Review | not run | Independent 2nd opinion | 0 | SKIPPED (spawned, non-interactive run) | n/a |
| Eng Review | `/autoplan` | Architecture & tests (required) | 0 | NOT RUN | n/a |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | NOT RUN (recommended for results page) | n/a |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | NOT RUN | n/a |

- **OUTSIDE COVERAGE:** none; skipped because this was a spawned run with no owner present.
- **VERDICT:** CEO review complete with concerns; no review is CLEAR; eng review required.

**UNRESOLVED DECISIONS:**
- Owner: approve iteration 3 scope in §7 (add / keep / cut items, one by one).
- Owner: what the public demo loads by default given development-only equity data (P7).
- Owner: accept freezing return models at four and dropping regime-switching/GARCH (P5).
- Owner: accept the simplified 3-step beginner wizard with an "Advanced" section (§8).

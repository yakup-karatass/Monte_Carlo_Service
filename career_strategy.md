# Career Strategy

*Status: 2026-11-17. These recommendations are judgment, not measured facts; no testing of what gets engagement was done.*

Related: [product_vision.md](product_vision.md), [roadmap.md](roadmap.md).

---

## 1. Why this project works for a CV

- It shows several skills at once: numerical methods, Rust/WebAssembly, performance work, front-end, UX for non-experts, and testing.
- It has a ten-second story: "a tool that tells you the chance your investment plan reaches its goal, and how sure that answer is."
- It produces concrete, measurable numbers: paths per second, error against closed-form answers, variance reduction factor.
- Market novelty doesn't matter for a CV. Rigor, validation and clear writing do.

**What would weaken it:** no validation or tests; claiming users, savings or accuracy that weren't measured; a sprawling scope that never ships; calling it "risk prediction" instead of "quantifying uncertainty under stated assumptions".

## 2. What engineers look for

- [ ] **Correctness evidence:** a published error table against closed-form answers.
- [ ] **Convergence diagnostics:** standard errors and confidence intervals in the UI.
- [ ] **Reproducibility:** seeded, deterministic runs and a documented random number generator choice.
- [ ] **Performance benchmarks:** JS vs. WASM vs. multiple workers, with charts and named hardware.
- [ ] **Variance reduction demo:** same accuracy with fewer paths, measured.
- [ ] **Tests and CI:** unit and statistical tests in GitHub Actions.
- [ ] **Clean README:** problem, method, results with plots, architecture diagram, limitations.
- [ ] **Honest limitations section.**
- [ ] **Live demo link** and a 60–90 second video.
- [ ] **A short write-up** explaining one insight.

## 3. LinkedIn post series (4–5 posts over a few weeks)

1. **Hook:** π estimated by random points, then "why this 80-year-old idea still powers risk models and AI search."
2. **Technical insight:** the variance reduction chart, with the real measured factor.
3. **Performance story:** "JS vs. WebAssembly vs. multiple workers: what I measured."
4. **Honesty post:** where Monte Carlo fails: bad inputs, fat tails, sequence risk, model choice.
5. **Launch post:** demo link, repo link, short video, what you learned.

Tips: lead with a visual; put one concrete number in the first two lines; link the repo in the comments; tag only people and companies you have a real reason to tag.

## 4. CV bullet templates

Fill the brackets only with measured numbers.

- *Built an in-browser Monte Carlo investment risk engine in Rust/WebAssembly; simulates 100,000 30-year scenarios in **[X] s** across Web Workers; validated against closed-form and Black-Scholes results to within **[error]**.*
- *Designed reproducible parallel simulation (deterministic per-batch seeding) with bit-identical results across worker counts; CI-published validation report.*
- *Reduced simulation error by **[X]%** at fixed compute using antithetic variates; compared bootstrap and parametric return models side by side.*

Put it under **Projects**, with the live link and repo link on the CV itself.

## 5. Extra credibility moves

- Cross-post a technical article (personal blog, dev.to, LinkedIn article).
- Contribute a fix to an open-source simulation or probabilistic library.
- Optionally reproduce one 2025–2026 Monte Carlo tree search paper ([monte_carlo_research.md](monte_carlo_research.md) §4.2) and publish a faithful comparison.

## 6. Learning path

1. Monte Carlo basics, Law of Large Numbers / Central Limit Theorem, error analysis (a few days).
2. Variance reduction and quasi-Monte Carlo (a week).
3. Finance basics: lognormal returns, Black-Scholes, VaR/CVaR, drawdown.
4. Rust, then Rust + WebAssembly; port the core loop.
5. UI, benchmarks and documentation.
6. Publish, then the post series.

Reading list in [monte_carlo_research.md](monte_carlo_research.md) §7.

## 7. Other project ideas considered

Kept for reference; the finance tool above is the chosen project.

| Idea | Why not chosen as flagship |
|---|---|
| Project forecasting from issue-tracker history | Lower differentiation |
| Monte Carlo tree search for LLMs/diffusion (paper reproduction) | Highest prestige but highest risk; possible later side project |
| Mobile app | Doesn't show Monte Carlo depth alone; planned as a thin client later |
| MCMC visual playground | Good for teaching, less practical relevance |

## 8. Launch drafts (2026-11-18, for the owner to edit)

*Numbers come from INTEGRATION_REPORT.md and app/public/validation/report.json. Wording follows risks_and_compliance.md §3: describe what the tool shows, never tell readers what to invest in.*

### LinkedIn post 1: the launch

> I built RiskLens: a Monte Carlo engine for investment plans that runs entirely in your browser.
>
> You describe a plan in three steps (what you put in, what you invest in, for how long), and it simulates 100,000 possible futures in about a second. The first thing you see is the answer: the chance of reaching your goal, with its range, a typical outcome, a bad case, and the chance of losing money. Below that: which single change moves the answer most.
>
> Under the hood:
> • Rust compiled to WebAssembly, split across Web Workers, with deterministic seeds: the same inputs give bit-identical results on any number of cores
> • four return models (lognormal, Student-t, stationary bootstrap, historical replay)
> • a validation report built in CI: golden vectors, an independent Python reference implementation, convergence tests
> • a strict Content Security Policy, Trusted Types and a 36-check end-to-end test in a headless browser
>
> The part I'm proudest of is a test that fails. A calibration backtest checks whether the "90% range" really contained 90% of real historical 10-year outcomes. It came out at 79% on one dataset and 97.5% on another. I didn't tune it until it passed. It's on the validation page, with the reason: overlapping windows leave only 5–8 independent outcomes.
>
> Educational tool, not financial advice. [link / demo video]

### LinkedIn post 2 (a week later): the calibration story
Hook: "My Monte Carlo model's 90% range only held 79% of the time. Here's what I learned." Content: expanding-window backtest, why parameter uncertainty widened the bands (65% → 79%), why 1926–2025 data overshoots (the 1930s inflate volatility), and why 43 overlapping windows are about 5 independent tests. Ends with what a non-expert should take from a range.

### CV bullets
- Built RiskLens, an in-browser Monte Carlo investment-risk engine (Rust → WebAssembly, React/TypeScript): 100,000 simulated paths in ~1 s across Web Workers, bit-identical results for any worker count.
- Designed a validation pipeline (golden vectors, independent Python reference, convergence and calibration backtests) published as a report in the app; kept a failing calibration gate honest rather than tuning it.
- Hardened the static site (CSP, Trusted Types, framing protection, worker message validation, pinned data hashes, CI dependency gates); 500+ automated tests including a headless-browser end-to-end suite.

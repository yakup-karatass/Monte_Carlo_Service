# Roadmap

*Status: accepted plan, 2026-11-17. Durations are rough estimates and depend on available hours and Rust experience.*

Related: [architectural_design.md](architectural_design.md), [product_vision.md](product_vision.md), [open_questions.md](open_questions.md).

---

## Phase 0: Validate the idea (weeks 1–2)
- [x] Target user, first market and project aim decided (2026-11-17, [open_questions.md](open_questions.md)).
- [x] License check of seven data sources ([data_sources.md](data_sources.md) §2).
- [ ] Decide the launch country (D2), which defines the later legal review.
- [ ] Interview 10–15 individual investors in more than one country if possible. Ask what they do today, what they don't trust, and whether they could enter expected return and volatility or upload their own data.
- [ ] Hands-on test of the closest free tools: simulations4all, Numiqo, MyFinanceTools, one retirement simulator. Record their weaknesses; these become the spec.
- [ ] Python reference implementation of the lognormal model and the goal-based template (ADR-012).
- [ ] Search for a commercially licensed equity total-return series (open question R1b).
- [ ] Check reuse terms of published capital market assumptions (R1c).

**Exit criterion:** at least 3 interviewees say they would use the tool for a real decision. If not, keep building it as a CV project but rethink the product framing.

## Phase 1: Engine core (weeks 3–5)
- [ ] Rust crate skeleton, CI, native test setup.
- [ ] Per-batch ChaCha8 seeding (ADR-004).
- [ ] Lognormal model with Cholesky correlation.
- [ ] Monthly loop (contributions, fees, inflation, rebalancing).
- [ ] Per-path summaries and accumulators (ADR-006).
- [ ] Conversion from user-entered arithmetic annual return/volatility to monthly log parameters.
- [ ] Validation cases V1, V2, V3, V6, V7, V10, V12, V13 ([methodology.md](methodology.md) §6).
- [ ] Pin exact versions of the random number crates.
- [ ] Native benchmarks.

## Phase 2: Browser engine (weeks 6–7)
- [ ] `wasm-bindgen` build and `run_batch` API (ADR-005).
- [ ] Worker pool, batch queue, ordered merger (ADR-003, ADR-004).
- [ ] Progressive results (ADR-007).
- [ ] Browser benchmark: 100,000 paths at 1/2/4/8 workers.

**Decision point:** if 100,000 paths are not done within a few seconds on a mid-range laptop, fix performance before building more UI.

## Phase 3: Product v1 (weeks 8–9)
- [ ] Assumption entry in the wizard (ADR-016), with ranges and warnings.
- [ ] CSV upload and in-browser validation (ADR-015).
- [ ] Data snapshot pipeline and first snapshot from commercially licensed series (rates, inflation).
- [ ] Stationary bootstrap with automatic block length; validation V4, V5.
- [ ] Model agreement panel.
- [ ] Goal-based wizard and results dashboard.
- [ ] Assumptions card and disclaimer.

## Phase 4: Trust features (weeks 10–11)
- [ ] Allocation comparison template.
- [ ] Sensitivity (tornado) chart.
- [ ] Reproducibility fingerprint and share links (ADR-011).
- [ ] PDF report.
- [ ] Methodology page and CI-generated validation page; validation V8, V9, V11.
- [ ] Accessibility pass.

## Phase 5: Launch (week 12)
- [ ] Legal review in the launch country ([risks_and_compliance.md](risks_and_compliance.md) §1). Before this, share only privately.
- [ ] Calibration backtest (stretch goal, [methodology.md](methodology.md) §8).
- [ ] Cross-browser test.
- [ ] Demo video, README, technical write-up.
- [ ] LinkedIn post series ([career_strategy.md](career_strategy.md)).

## After v1
- Student-t and historical replay models.
- Lump sum vs. monthly investing; drawdown and depletion templates.
- Sobol sequences (after finding a verified implementation).
- Small-business capital project template.
- Mobile thin client on the same engine.

# Product Vision

*Status: accepted direction, 2026-11-17. Working name "RiskLens" is a placeholder; check that the name is free before using it publicly.*

Related documents: [architectural_design.md](architectural_design.md), [methodology.md](methodology.md), [risks_and_compliance.md](risks_and_compliance.md).

---

## 1. One-line pitch

**See the range of outcomes before you invest.** A free, in-browser tool that tells you how likely an investment plan is to reach your goal, how bad it could get, and how sure the answer is.

## 2. Problem

- People make investment decisions from a single projected number ("7% a year gets you €150,000"). That number hides how wide the range of outcomes is.
- Best/base/worst spreadsheets give three cases with no sense of how likely each is.
- Professional Monte Carlo tools cost about €1,000–3,500 per user per year and need statistical knowledge. Free web calculators exist but rarely show how reliable their answer is, which model they used, or how the answer changes under another model. (See [monte_carlo_research.md](monte_carlo_research.md) §5.)
- The documented barrier to using Monte Carlo is that it is "too complicated".

## 3. Who it is for

**Decided (2026-11-17): individual investors, meaning anyone who wants to invest in something, in any market.**

| Persona | Need | Priority |
|---|---|---|
| **Individual investor** saving towards a goal | "Will my plan get me there? Which allocation is safer?" | Primary |
| **Individual investor** comparing specific options (an index fund vs. gold vs. a savings account, for example) | "Which option fits my risk limit?" | Primary |
| **Small-business owner** weighing a capital investment | "What is the chance this investment loses money?" | Later template |

**Any market can be first**, so nothing in the product assumes a country, currency or exchange. Users describe their assets either by entering expected return and volatility (with links to published market assumptions for guidance) or by uploading their own historical data. See [data_sources.md](data_sources.md) §4.

## 4. User story

**Deniz** is 32 and puts €400 a month into investments, with €20,000 saved. Their goal is €150,000 in today's money within 15 years. A friend says "go all-equity"; their bank suggests 60/40. Each source gives one confident number.

1. Deniz opens the site. No signup. The landing page shows thousands of simulated paths fanning out.
2. A wizard asks plain questions: how much now, how much monthly, for how long, what goal. Then: which portfolios to compare. Deniz picks 60/40, 80/20 and 100% equity.
3. Within a second the first results appear; over the next few seconds the numbers settle and the uncertainty band narrows.
4. The result, in plain words:
   - **60/40:** 41% chance of reaching €150k (±0.3 pts). In the worst 5% of cases, the plan ends below €110k.
   - **100% equity:** 58% chance of reaching €150k. In the worst 5% of cases, it ends below €95k, and a 45% fall along the way is not unusual.
5. The **model agreement** panel shows that under a different return model, the 100% equity figure is 52% instead of 58%. The honest answer is "roughly 52–58%".
6. The **sensitivity** chart shows the monthly contribution matters more than the allocation. Raising it to €500 lifts every option by about 15 points.
7. Deniz downloads a one-page report with every assumption listed, and a link that regenerates the identical result.

The tool never says "choose 100% equity". It says: "under these assumptions, 100% equity has the higher chance of reaching your goal and the deeper worst cases. Which matters more is your call." The figures in this story are illustrative, not computed.

## 5. Website structure

| Page | Contents |
|---|---|
| **Landing** | Live fan-of-paths animation; one sentence pitch; "Try it" button, no signup; three-line explanation of Monte Carlo |
| **Wizard** | Step-by-step: currency → amounts → horizon → goal → assets → portfolios → options (fees, inflation, rebalancing). For each asset, either enter expected return and volatility (with ranges, warnings for implausible values, and links to published market assumptions), choose a permitted preset, or upload a CSV of historical returns. Plain-language help on every field |
| **Data** | Shows what data the result uses, its source and license, and the upload area for CSV files (processed in the browser only) |
| **Results dashboard** | Headline: goal probability with confidence interval. Wealth fan chart (5th/50th/95th percentile), terminal wealth histogram with shortfall region shaded, drawdown histogram. Live path counter and narrowing interval during the run |
| **Compare** | Portfolios side by side; ranking by a criterion the user picks (highest goal probability, smallest worst-5% loss, smallest typical drawdown) |
| **Model agreement** | Headline metric under each model, with the range stated in words |
| **Sensitivity** | Tornado chart: which input moves the answer most |
| **Assumptions card** | Model, data period, fees, inflation, rebalancing, and "what this ignores" (taxes, changing behavior, regime shifts, estimation error) |
| **Report** | One-page PDF; share link; reproducibility fingerprint |
| **Methodology** | How the engine works, each model, citations |
| **Validation** | Live report: engine vs. closed-form answers, error vs. path count, determinism and benchmark results |
| **About / disclaimer** | Educational purpose; not advice |

## 6. Templates

| Version | Template | Question it answers |
|---|---|---|
| v1 | **Goal-based plan** | How likely am I to reach my target? |
| v1.1 | **Allocation comparison** | Which of these portfolios fits my risk limit best? |
| v2 | **Lump sum vs. monthly investing** | Invest it all now or spread it out? |
| v2 | **Drawdown and depletion** | How far could it fall? Could withdrawals run it dry? |
| later | **Small-business capital project** | What is the chance this investment loses money? |

## 7. Design principles

1. **Plain language first.** "41% chance of reaching your goal", with VaR/CVaR and other jargon available on hover.
2. **No bare numbers.** Every figure shows its uncertainty and the model that produced it.
3. **Assumptions are visible.** One click from any number to the assumptions behind it.
4. **No advice wording.** "Under these assumptions…", never "you should…". See [risks_and_compliance.md](risks_and_compliance.md).
5. **Fast feels trustworthy.** First result within a second; progress visible.
6. **Accessible.** Keyboard navigation, colorblind-safe palette, text alternatives for every chart, works at phone width.
7. **Private by default.** Inputs stay in the browser; this is stated, not just true.

## 8. Differentiation

Free tools already exist, so the product competes on **trust and clarity**, not on running Monte Carlo at all:

| Feature | Typical free tool | This product |
|---|---|---|
| Confidence interval on each number | Rare | Always |
| Several return models compared | Rare | Model agreement panel |
| Public validation against known answers | Rare | Validation page, updated every release |
| Reproducible, citable result | Rare | Fingerprint + share link |
| Data provenance and license | Rare | Every result names its data source and license |
| Works for any market | Often one country | Own assumptions or own data upload, any currency |
| Plain-language wizard | Varies | Core design goal |

These "rare" judgments are based on search summaries, not on hands-on testing. Testing the closest competitors is a roadmap task ([roadmap.md](roadmap.md)).

## 9. Success measures

- **Engineering:** 100,000 paths in a few seconds on a mid-range laptop; validation suite green; determinism test passing.
- **Users:** in interviews, at least 3 of 10–15 people say they would use it for a real decision (see [roadmap.md](roadmap.md)).
- **Understanding:** in a usability test, users correctly restate what "41% ± 0.3" means.
- **Career:** a live demo, public repository, validation report and write-up (see [career_strategy.md](career_strategy.md)).

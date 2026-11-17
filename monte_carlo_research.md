# Monte Carlo Methods: Research Findings

*Compiled 2026-11-17. Sections marked **[Sourced]** come from web searches. Sections marked **[Background]** come from general knowledge of the field and were not re-verified online. Check those against primary sources before quoting them publicly.*

This file holds research only. Decisions and designs that came out of it live in other files (see [README.md](README.md)).

---

## 1. What Monte Carlo is

Monte Carlo (MC) is a family of methods that use **repeated random sampling** to get numerical answers to problems that are hard or impossible to solve in closed form. [Sourced]

The usual recipe:

1. Define the domain of possible inputs.
2. Draw random inputs from a probability distribution.
3. Run a deterministic computation on each draw.
4. Aggregate the results (mean, quantiles, probabilities).

The textbook example is estimating π. Scatter random points in a square, count the fraction that land inside the inscribed circle, and multiply by 4.

The three main jobs are **numerical integration, optimization, and sampling from a probability distribution**. [Sourced]

### Why it works [Background]
- **Law of Large Numbers:** the sample average converges to the true expected value.
- **Central Limit Theorem:** the error shrinks like **1/√N**, whatever the dimension.
- Deterministic grid methods get exponentially worse as dimensions grow (the "curse of dimensionality"). MC's error rate does not depend on dimension, which is why it wins on high-dimensional integrals.
- The price is that error falls slowly. Ten times more accuracy needs 100 times more samples.

### Aim in one sentence
Replace "solve the equations exactly" with "simulate many possible worlds and measure what happens", so you get an **answer plus an uncertainty estimate**.

**Monte Carlo does not predict the future.** It shows the range of outcomes that follow from stated assumptions. It also does not choose a decision on its own: a decision needs a criterion (expected value, worst-case loss, probability of a shortfall) applied to the simulated distributions.

---

## 2. Short history [Sourced]

- **Precursors:** Buffon's needle problem is an early example of statistical sampling.
- **1930s:** Enrico Fermi experimented with sampling while studying neutron diffusion, but did not publish.
- **1940s, Los Alamos:** Stanislaw Ulam conceived the modern method. John von Neumann and Nicholas Metropolis developed it for neutron travel through radiation shielding. Metropolis proposed the name, after the Monte Carlo Casino in Monaco.
- **From 1945:** electronic computers made the method practical.

Later milestones [Background]: the Metropolis algorithm (1953), Metropolis-Hastings (1970), Gibbs sampling (1984), particle filters / sequential MC (1990s), and Monte Carlo Tree Search (2006, later central to AlphaGo).

---

## 3. Main families of methods [Background]

| Family | Idea | Typical use |
|---|---|---|
| **Plain / crude MC** | Average f(x) over random x | Integrals, risk estimates |
| **Variance reduction** (antithetic, control variates, importance sampling, stratified) | Same accuracy with fewer samples | Rare-event risk, derivative pricing |
| **Quasi-Monte Carlo** | Low-discrepancy sequences (Sobol, Halton) instead of pure random | Faster convergence than 1/√N on smooth problems |
| **MCMC** (Metropolis-Hastings, Gibbs, Hamiltonian MC / NUTS) | Markov chain whose stationary distribution is the target | Bayesian inference |
| **Sequential MC / particle filters** | Weighted particles tracking a changing distribution | Tracking, robotics, state estimation |
| **Monte Carlo Tree Search (MCTS)** | Random playouts guide a search tree | Games, planning |
| **Kinetic / Metropolis MC** | Sampling physical configurations | Statistical physics, materials, molecules |

---

## 4. How people use it in practice

### 4.1 Established application areas [Sourced, general-level]
- **Physics and nuclear:** particle transport and QCD calculations. Detector simulation tools such as GEANT and PYTHIA are cited.
- **Medicine:** imaging and radiation dosimetry in radiotherapy.
- **Finance:** company valuation, investment appraisal, derivative pricing, risk management, portfolio optimization, credit default risk.
- **Project management:** probability of finishing on time and on budget, often with triangular distributions for task durations.
- **Engineering:** reliability analysis, structural loads, queueing, semiconductor device modeling.
- **Life sciences:** drug-protein interaction screening, clinical trial success probability, protein structure prediction by simulated annealing.
- **Graphics and games:** path tracing in film rendering, game AI.

*Source quality warning:* most "applications" results were encyclopedia pages, lecture notes or vendor blogs. A vendor blog says NASA uses MC for mission planning; this could not be confirmed from a NASA source.

### 4.2 Active research (2025–2026) [Sourced]
Monte Carlo ideas are being merged with generative AI:

- **Monte Carlo Tree Diffusion (MCTD)**, arXiv 2502.07202 (Feb 2025, latest revision Jan 2026). Combines diffusion-based planning with tree search for "System 2" planning. [arXiv](https://arxiv.org/abs/2502.07202v6)
- **Fast-MCTD**, arXiv 2506.09498 (June 2025). Reduces the compute cost of MCTD, which comes from sequential tree search combined with repeated denoising. [arXiv](https://arxiv.org/abs/2506.09498v3)
- **McDiffuSE**, arXiv 2602.12586 (Feb 2026). Uses MCTS to choose the slot-filling order in masked diffusion language models. Training-free; reports matching or beating autoregressive models on five of six reasoning benchmarks. [arXiv](https://arxiv.org/abs/2602.12586)
- **TreeDiff** (ACM Web Conference 2026). MCTS as an inference-time controller for diffusion-based graph generation.

Common pattern: **MC search at inference time improves a pretrained model without retraining.**

### 4.3 Known caveats [Sourced]
- Computational cost can be very high.
- Some researchers think MC is overused as a "lazy way out" when analytic or experimental approaches would do.
- Results are only as good as the input distributions.

---

## 5. Market and competitor findings [Sourced]

*Search summaries only; the tools were not opened and prices are vendor-reported list prices.*

### 5.1 Professional tools (paid, specialist users)

| Tool | List price (vendor-reported, 2026) |
|---|---|
| @RISK (Lumivero) | about EUR 2,900–3,500 per user per year |
| ModelRisk (Vose) | up to about EUR 1,550 per user per year |
| Analytic Solver (Frontline) | about USD 2,500 per year |
| Analytica | USD 1,000–4,000 per year, limited free tier |
| Oracle Crystal Ball | no published price; one source says it is no longer sold to new customers (verify) |

Sources: [Vose, @RISK alternatives](https://www.vosesoftware.com/Articles/At-RISK-Alternatives.php), [Analytica tool comparison](https://analytica.com/decision-technologies/comparing-monte-carlo-simulation-software/), [Incertive project risk tools](https://incertive.com/blog/best-project-risk-analysis-tools). Most are vendor-run comparisons.

### 5.2 Free browser tools
- [simulations4all Risk Management Simulator](https://simulations4all.com/simulations/project-risk-analysis-simulator): business mode with NPV distribution, payback probability, cash runway.
- [Numiqo Monte Carlo calculator](https://numiqo.com/statistics-calculator/monte-carlo-simulation): browser-only, no account, six distributions, custom output formula, fixed seed.
- [MyFinanceTools](https://myfinancetools.io/monte-carlo-simulator/): states figures never leave the device, so browser-only privacy is not unique.
- Retirement and portfolio simulators: [QuantCalc](https://quantcalc.app/monte-carlo-simulation-tool/), [QuantOracle](https://quantoracle.dev/monte-carlo-simulation-calculator), [Calcify](https://calcify.co.uk/investment-portfolio-growth-simulator).

### 5.3 Open-source projects

| Project | What it is |
|---|---|
| [Retirement Planner](https://github.com/tuangatech/retirement-planner) | React app, 10,000 MC runs in a Web Worker |
| [Heston simulator](https://github.com/dkahdian/heston) | Interactive Heston stochastic-volatility MC, tagged WebAssembly |
| [monteplan](https://pypi.org/project/monteplan/) | Python planning with Student-t and block bootstrap returns, Streamlit UI |
| [asset-sim](https://github.com/platers/asset-sim) | Streamlit asset growth simulator |
| [Monte Carlo Engine](https://github.com/thatsinewave/monte-carlo-engine) | Generic client-side JS engine (MIT) |
| [Backcel](https://github.com/jonaskello/backcel) | Backtesting with WebAssembly; Monte Carlo features unconfirmed |

### 5.4 Startup runway tools
- Most runway calculators are deterministic. A few use Monte Carlo: a [USD 149 Excel survival-probability model](https://flevy.com/browse/marketplace/business-survival-probability-financial-model-11014) and the [Cash Flow Risk Simulator](https://www.producthunt.com/p/self-promotion/the-cash-flow-risk-simulator-cfrs).
- One runway calculator deliberately avoids Monte Carlo, arguing that early-stage inputs are too unstable for the precision to mean anything.

### 5.5 Adoption evidence by sector
- **Construction and project work:** a 2012 Construction Industry Institute study, cited by [ENR](https://enr.com/articles/8928-probabilistic-risk-analysis-generates-big-returns), found about 56% of firms use probabilistic risk methods, more on larger projects. A [University of Colorado thesis](https://www.colorado.edu/lab/gpo/2012/05/01/applying-probabilistic-risk-analysis-design-and-construction) reports better cost and schedule control and decision confidence, but says the methods are still not pervasive. Verify the original CII report before quoting the 56%.
- **Small businesses:** no survey measuring Monte Carlo use was found. Indirect sources say small firms rarely account for uncertainty formally, and name complexity, probability knowledge and software cost as barriers.
- **Startups:** the least certain sector (see 5.4).

### 5.6 Conclusions
- The basic idea is not new; free versions exist. A paid professional tier exists at prices small users won't pay.
- The opportunity is in the middle: **rigor and trust at consumer-grade usability**.
- The documented barrier is "too complicated". The product's value lies in removing that barrier, not in raw computation. (Inference, not a source claim.)

| Question | Answer |
|---|---|
| Is the idea new? | No. Free basic versions exist. |
| Is there demand? | Plausible for project risk. Unproven for small investors and businesses. |
| Strong CV project? | Yes. Engineering rigor, validation and writing are what recruiters judge. |
| Viable business? | Unproven. Interview users first; check regulation before advice-like output. |

---

## 6. Finance-specific method findings [Sourced]

- **Fat tails depend on horizon.** Kitces research argues daily and monthly returns show fat tails, but at annual horizons they largely fade, because long-run returns show negative serial correlation. A model built on annual data can therefore overstate long-run risk. [Kitces on fat tails vs. safe withdrawal rates](https://www.kitces.com/blog/monte-carlo-analysis-risk-fat-tails-vs-safe-withdrawal-rates-rolling-historical-returns/)
- **Sequence risk.** Constant-average-return simulations can miss early bad-market sequences. A common remedy is to also replay actual historical return sequences. [PortfolioPilot, what Monte Carlo retirement models miss](https://portfoliopilot.com/retirement-planning/resources/monte-carlo-retirement-models-what-they-miss)
- **Spending behavior.** Many models assume a fixed inflation-adjusted withdrawal, which does not match real behavior.
- **Bootstrap vs. parametric.** Practitioner guidance: parametric MC suits a trusted model and scenarios beyond observed history; bootstrap avoids distribution assumptions. [Ryan O'Connell, simulation methods comparison](https://ryanoconnellfinance.com/simulation-methods-comparison/)
- **Papers to read in full before citing** (only excerpts were seen):
  - [Estimation risk in financial risk management](https://typeset.io/pdf/estimation-risk-in-financial-risk-management-56p5b88xag.pdf): GARCH + Student-t, resampled confidence intervals for VaR and expected shortfall.
  - [Block vs. stationary bootstrap for VaR/ES](https://springerlink.bibliotecabuap.elogim.com/content/pdf/10.1057/s41283-017-0023-y.pdf).
  - [Filtered historical simulation comparison](https://core.ac.uk/download/213979989.pdf).
  - [Grané and Veiga, minimum capital risk requirements](https://core.ac.uk/download/29427616.pdf).
- **Regulation:** no reliable FINRA or SEC rule text was found. See [risks_and_compliance.md](risks_and_compliance.md).

### 6.1 Engineering findings [Sourced]
- **WebAssembly threads** need cross-origin isolation (COOP/COEP headers). Sources conflict on browser support. [web.dev on cross-origin isolation](https://web.dev/coop-coep), [Rust+Wasm threads lesson](https://rustwasm.pages.dev/en/learn/multithreading), [Apryse FAQ](https://docs.apryse.com/web/faq/wasm-threads)
- **Reproducible parallel random numbers in Rust:** fixed batch sizes with seeded ChaCha give reproducible results; avoid `SmallRng`/`StdRng` for reproducibility; PCG streams can be correlated; xoshiro has `jump()` for non-overlapping streams. [Rand book: parallel RNGs](https://www.rustmax.net/library/rand-book/guide-parallel)
- **Sobol sequences in Rust:** the `vrd` crate lists Sobol/Halton behind a feature flag; no verified dedicated Sobol crate was found.

### 6.2 Data license findings [Sourced]
Checked 2026-11-17. Kenneth French library: underlying MSCI/Bloomberg/CRSP data; no clear redistribution terms. FRED: copyrighted series need owner permission for commercial use. JST Macrohistory: non-commercial license. Shiller: no stated license. World Bank: CC BY 4.0 by default, commercial use allowed. Yahoo and Yahoo-derived datasets: personal or non-commercial use. No openly licensed multi-country monthly equity total-return dataset was found. Details and links in [data_sources.md](data_sources.md) §2.

### 6.3 Formula and engineering checks [Sourced]
Formula checks (lognormal, Wilson, quantile intervals, stationary bootstrap, Student-t, antithetic) are logged in [methodology.md](methodology.md) §10. Architecture checks (module workers, transferables, random number reproducibility, WASM speed, Sobol crates) are logged in [architectural_design.md](architectural_design.md) §15.

---

## 7. All sources

**Method and history**
- [Monte Carlo history and people (UW)](https://faculty.washington.edu/seattle/MC-2008/History.html)
- [Monte Carlo method, encyclopedia mirror](https://static.hlt.bme.hu/semantics/external/pages/NPteljes/en.wikipedia.org/wiki/Monte_Carlo_method.html)
- [Monte Carlo Methods I, Colorado Mesa University lecture notes](https://org.coloradomesa.edu/~jworkman/teaching/fall19/471/mcmethods.pdf)
- [Lumivero, Monte Carlo simulation examples](https://lumivero.com/resources/blog/monte-carlo-simulation-examples/) (vendor blog)

**Recent research:** see 4.2. **Market and competitors:** see section 5. **Finance and engineering:** see section 6.

**Background reading [Background, verify before citing]:** Glasserman, *Monte Carlo Methods in Financial Engineering*; Owen, *Monte Carlo theory, methods and examples*; Robert & Casella, *Monte Carlo Statistical Methods*; Metropolis & Ulam (1949), "The Monte Carlo Method".

---

## 8. Limits of this research
- All searches returned summaries. The competitor tools were not opened, papers were not read in full, and licenses were not confirmed.
- Results skewed toward general and vendor content, with few primary sources.
- Not confirmed: NASA mission-planning use; the CII 56% figure; Crystal Ball availability.
- Not found: 2025–2026 work on sequential MC, MCMC or quasi-MC; a verified Rust Sobol crate; FINRA/SEC rule text.
- Browser support for WebAssembly threads was conflicting across sources.

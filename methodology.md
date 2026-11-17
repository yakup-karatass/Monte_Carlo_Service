# Methodology

*Status: accepted design, revised 2026-11-17 after a web check of the formulas. Each section now says whether its formula was **[Checked]** against an online source (linked), or is still **[Background]** (general knowledge, not yet checked). Read the linked sources in full before publishing the methodology page. The verification log is in §10.*

This document defines what the engine computes and how its correctness is proved. The architecture that runs it is in [architectural_design.md](architectural_design.md).

---

## 1. Notation

| Symbol | Meaning |
|---|---|
| N | number of simulated paths (default 100,000) |
| T | horizon in months |
| K | number of assets |
| w | portfolio weights (sum to 1) |
| r_t | vector of asset returns in month t |
| W_t | portfolio wealth at end of month t |
| c_t | contribution in month t (negative for withdrawal) |
| f | annual fee rate |
| G | goal amount |

## 2. The monthly loop

For each path, for t = 1..T, in this order:

1. **Draw returns** r_t from the chosen model (§3).
2. **Grow holdings:** each asset holding h_k ← h_k × (1 + r_{t,k}).
3. **Fees:** each holding × (1 − f/12).
4. **Contribution or withdrawal:** add c_t split by target weights; for withdrawals, take proportionally. If wealth would fall to ≤ 0, set it to 0 and mark the path **ruined**.
5. **Rebalance** to target weights if the rule says so (monthly, or in month 12 of each year).
6. **Track** running peak and maximum drawdown; store yearly wealth at month 12, 24, …

**Inflation:** if the goal is in today's money, the engine works with **real** returns (nominal minus inflation, taken from the same historical month in bootstrap, or a fixed rate in parametric models). The assumptions card states which.

**Order matters:** the order above is fixed and documented, since a different order (contribution before growth, for example) gives slightly different numbers.

## 3. Return models

### 3.1 Parametric lognormal (v1) [Checked: lognormal facts; Background: Cholesky step]
- Monthly log-returns x_t = ln(1 + r_t) are multivariate normal with mean vector **m** and covariance Σ.
- Draw: x_t = m + L z_t, where L is the Cholesky factor of Σ (Σ = L Lᵀ) and z_t is a vector of independent standard normals.
- m and Σ come from the data, or from user-entered assumptions (§7).
- Weakness: thin tails, no volatility clustering, no serial correlation.

**Notation warning (found during the check).** Textbooks on geometric Brownian motion usually write the drift μ as the growth rate of the *expected* price, so the log-return mean is (μ − σ²/2) per period ([LibreTexts, GBM](https://stats.libretexts.org/Bookshelves/Probability_Theory/Probability_Mathematical_Statistics_and_Stochastic_Processes_(Siegrist)/18%3A_Brownian_Motion/18.04%3A_Geometric_Brownian_Motion); [Sigman, Columbia notes](https://columbia.edu/~ks20/4404-16-Fall/Notes-GBM.pdf)). This document uses **m = the mean of the log-return** instead. The two are related by m = μ − σ²/2. Code, UI and documentation must name which one they mean:
- Engine parameters: `log_mean` (m) and `log_vol` (σ).
- User-facing inputs are usually the *expected arithmetic* annual return (what asset managers publish). Convert before simulating, and test the conversion (validation V12).

### 3.2 Stationary block bootstrap (v1) [Checked: references; Background: algorithm details]
- Resample whole **historical months** (all assets and inflation from the same month together, so cross-asset correlation is preserved).
- Stationary bootstrap (Politis & Romano, "The stationary bootstrap", *Journal of the American Statistical Association* 89:1303–1313, 1994): each month, with probability 1/L start a new block at a uniformly random historical month; otherwise continue to the next historical month (wrapping around at the end). Block lengths are therefore geometric with mean L.
- **Block length (changed after the check):** instead of a fixed L = 12, estimate L from the data with the Politis & White (2004) automatic selection method, **using the corrected version** in [Patton, Politis & White (2009), *Econometric Reviews* 28(4):372–375](https://public.econ.duke.edu/~ap172/Patton_Politis_White_2009.pdf). The original 2004 estimator for the stationary bootstrap had to be modified. Show the chosen L on the assumptions card and its sensitivity on the validation page.
- Data come from a bundled open snapshot or a user upload ([data_sources.md](data_sources.md) §4).
- Blocks keep short-term volatility clustering and serial correlation. Weakness: cannot produce scenarios worse than history's worst stretches.

### 3.3 Correlated Student-t (v2) [Checked]
- Like §3.1, but z_t is replaced by a multivariate t vector with ν degrees of freedom: z_t = y / √(s/ν), with y a standard normal vector and s an independent chi-squared(ν) draw (one s per month, shared by all assets).
- The covariance of such a vector is ν/(ν − 2) times the scale matrix, so scale by √((ν − 2)/ν) to keep the covariance equal to Σ (requires ν > 2). Sources: [Wikipedia, multivariate t](https://en.wikipedia.org/wiki/Multivariate_t-distribution); [RATS reference](https://www.estima.com/webhelp/topics/studenttmultivariate.html).
- With a non-identity correlation matrix, the marginals are Student t but the joint draw is not the "standard" multivariate t. That is acceptable here; test the simulated covariance empirically (validation V6).
- Default ν estimated from data or set to 5; shown on the assumptions card.

### 3.4 Historical sequence replay (v2) [Sourced idea, Background method]
- Run the plan over every historical window of length T, in order. This shows real sequence risk (see [monte_carlo_research.md](monte_carlo_research.md) §6).
- The number of scenarios is limited by history (for example 100 years of monthly data and a 30-year horizon give about 840 overlapping windows, which are not independent). Present it as a **stress test**, not as a probability estimate.

### 3.5 Why several models [Sourced]
- Kitces argues fat tails seen in monthly data largely fade at annual horizons, so one model can overstate or understate long-run risk depending on construction.
- Constant-return simulations miss sequence risk.
- The product therefore shows the headline number under each model and states the range ("roughly 52–58% depending on the model").

### 3.6 Parameter uncertainty for historical estimates (iteration 3) [Documented implementation]
- For historical lognormal and Student-t runs, the monthly log-return mean is estimated from E months of data. Each path draws one mean shift δ from N(0, Σ/E), where Σ is the estimated monthly covariance matrix, then holds that shifted mean for the path. This represents uncertainty in the estimated mean in addition to the month-to-month return variation.
- The same mean shift is applied to Student-t shocks. Antithetic pairs use +δ and −δ for their two paths. The draw is deterministic for a given seed and batch, so runs stay reproducible across worker counts.
- E is the number of historical months used for the estimate. User-entered assumptions treat their supplied means as fixed; bootstrap and replay keep their historical sampling methods and do not add this parameter draw.
- Reported confidence intervals still describe simulation error of the estimated output. The parameter draw widens the simulated outcome distribution; it does not turn the interval into a guarantee about future outcomes.

## 4. Variance reduction [Background]

### 4.1 Antithetic variates (v1, parametric models only) [Checked]
- For each draw sequence z_1..z_T, also simulate the path with −z_1..−z_T.
- The pair average is unbiased. Its variance is lower when the output is a **monotone** function of the shocks, because the two halves of the pair are then negatively correlated; the variance of a pair average relative to two independent paths scales with (1 + ρ). For non-monotone outputs, the correlation can be positive and variance can **increase**. Sources: [Purdue notes on antithetic variates](https://www.cs.purdue.edu/homes/amakur/docs/AntitheticVariates.pdf); [Toronto paper](https://www.utstat.toronto.edu/craiu/Papers/161.pdf).
- Which metrics are monotone: terminal wealth and goal probability are monotone in returns when contributions are fixed. **Maximum drawdown is not**, and neither are withdrawal-plan ruin rates in general. Measure the effect per metric (validation V9) and switch antithetic off for any metric where it doesn't help.
- **Confidence intervals use the N/2 pair averages as independent samples**, not the N individual paths, with a t- or normal interval on those averages. [Background; confirm in Glasserman or Owen.]

### 4.2 Quasi-random sequences (later) [Checked: crates exist]
- Sobol sequences for parametric models. Rust crates found: [`sobol_burley`](https://docs.rs/sobol_burley/latest/src/sobol_burley/lib.rs.html) (Owen-scrambled, seedable, based on Burley's hash-based scrambling, **maximum 2^16 = 65,536 points per sequence**, fewer than the 100,000 default), [`sobol`](https://docs.rs/crate/sobol/latest) (Joe-Kuo direction numbers, no scrambling mentioned), and `sobol-qmc` (a fork of `sobol`). Maintenance status and quality not checked.
- The 2^16 limit means 100,000 paths would need two independently seeded scrambles, or another crate. Decide when this feature is built.
- Not used with bootstrap.

## 5. Statistics reported to the user [Background]

### 5.1 Probabilities (goal reached, loss, ruin) [Checked]
- Estimate p̂ = k / N, where k is the number of paths with the event.
- Interval: **Wilson score interval** at 95%, which behaves well even near 0% or 100%. It comes from inverting the score test; its center is pulled slightly toward 1/2. A continuity-corrected version exists and is recommended for small samples; at the sample sizes used here (≥ 10,000) the correction is negligible and not used. Sources: [Minitab methods and formulas](https://support.minitab.com/minitab/help-and-how-to/statistics/basic-statistics/how-to/1-proportion/methods-and-formulas/methods-and-formulas); [Wallis, UCL](https://www.ucl.ac.uk/english-usage/statspapers/confidence-intervals.pdf); [Wilson interval properties, arXiv 2109.12464](https://arxiv.org/pdf/2109.12464). The formula below is the standard form; check it against one of these before implementation:
  center = (p̂ + z²/(2N)) / (1 + z²/N), half-width = z / (1 + z²/N) × √(p̂(1 − p̂)/N + z²/(4N²)), with z = 1.96.
- At N = 100,000 the half-width is at most about 0.3 percentage points.

### 5.2 Means
- Sample mean ± 1.96 × s / √N, where s is the sample standard deviation (using pair averages under antithetic sampling).

### 5.3 Quantiles (5th, 25th, 50th, 75th, 95th percentile of wealth) [Checked]
- Point estimate: the sample quantile.
- Interval: **order-statistic (binomial) interval**. The number of sample values below the true q-quantile is Binomial(N, q), so the interval between two order statistics has a coverage given by binomial probabilities (at least, not exactly, the nominal level). For large N, use the normal approximation: ranks N·q ± 1.96·√(N·q·(1 − q)), rounded outward. Distribution-free; no extra simulation needed. Sources: [Penn State STAT 415, lesson 19](https://online.stat.psu.edu/stat415/book/export/html/835); [Real Statistics](https://real-statistics.com/order-statistics/confidence-intervals-order-statistics/normal-confidence-intervals-for-percentiles/).
- For small N (interim results), use exact binomial ranks instead of the approximation.

### 5.4 Maximum drawdown
- For each path, the largest fall from a running peak: max over t of (peak_t − W_t) / peak_t, computed monthly.
- Report the median and 95th percentile across paths, each with an order-statistic interval.

### 5.5 Definitions shown in the UI
| Term | Definition |
|---|---|
| Goal probability | Share of paths with terminal wealth ≥ G |
| Loss probability | Share of paths whose terminal wealth is below the total amount contributed |
| Worst-5% outcome | 5th percentile of terminal wealth |
| Average of worst 5% (CVaR) | Mean terminal wealth of the worst 5% of paths |
| Ruin probability | Share of paths that hit zero during withdrawals |
| Model agreement | Minimum and maximum of a headline metric across models |

**Interval scope:** the confidence intervals measure **simulation error only**. They do not cover model error or parameter estimation error. The UI says this next to every interval, and the model agreement panel gives a rough sense of model error.

## 6. Validation suite

Each case runs in CI natively, and in a headless browser for the WASM build. A case passes if the estimate lies within **4 standard errors** of the known answer (with fixed seeds, tests are deterministic; 4 SE keeps a correct engine from failing by chance on a seed change).

| ID | Case | Known answer [Background] |
|---|---|---|
| V1 | Zero volatility, constant monthly return r, contributions c | Exact: W_T = W_0(1+r)^T + c((1+r)^T − 1)/r. Must match to floating-point tolerance |
| V2 | One asset, lognormal, no contributions, no fees (m = monthly log-return mean, σ = monthly log-return volatility, T months) | E[W_T] = W_0·exp(T(m + σ²/2)); median = W_0·exp(Tm); P(W_T ≥ G) = Φ((Tm − ln(G/W_0)) / (σ√T)). [Checked: equivalent to the GBM forms with m = μ − σ²/2] |
| V3 | European call under risk-neutral lognormal | Black-Scholes price |
| V4 | Bootstrap on a constant-return series | Same exact answer as V1 |
| V5 | Bootstrap mean behavior | Sample mean of resampled monthly returns ≈ historical mean (within SE) |
| V6 | Correlation | Sample correlation of simulated asset returns ≈ target Σ |
| V7 | Convergence | log(error) vs. log(N) for V2 has slope ≈ −0.5 |
| V8 | Interval coverage | Repeat V2 at N = 10,000 for 1,000 seeds; the 95% interval covers the truth in about 95% of runs (within binomial tolerance) |
| V9 | Antithetic | Variance of V2's estimate drops; report the factor |
| V10 | Determinism | Same seed, 1 vs. 8 workers → bit-identical output |
| V11 | Cross-implementation | Rust vs. Python reference agree within intervals on all v1 templates |
| V12 | Parameter conversion | An expected arithmetic annual return and volatility entered by the user, converted to monthly log parameters and simulated, reproduce the entered expected annual growth and volatility within tolerance |
| V13 | Generator test vectors | Fixed seeds produce stored "golden" output values; fails if a dependency update changes the random stream (see [architectural_design.md](architectural_design.md) ADR-004) |

The validation page shows each case, its tolerance, the measured error, and pass/fail, generated by CI for every release.

## 7. Parameters [Background]

Parameters come from one of three places ([data_sources.md](data_sources.md) §4):
- **User-entered assumptions:** expected annual return, annual volatility, correlations. Converted to monthly log parameters (§3.1 notation warning; validation V12). Forward-looking capital market assumptions published by asset managers are a credible reference, but their numbers are not copied into the product.
- **Estimated from bundled open data or a user upload:** monthly log-return means, covariance matrix, and (v2) t degrees of freedom.
- Real returns: computed month by month from nominal returns and inflation in the same snapshot.
- Historical mean estimation error is represented for lognormal and Student-t by the per-path mean draw in §3.6. User-entered assumptions are treated as fixed, and bootstrap and replay do not use this parametric adjustment.
- The assumptions card shows the estimated parameters and the data period used.

## 8. Calibration backtest (iteration 3)

Question: when the tool's 90% band is computed from data available at a past date, how often did the actual outcome fall inside it?

1. For each eligible January start, estimate parameters using only earlier history (an expanding window with at least 120 months).
2. Simulate a 10-year horizon and record the 5th–95th percentile band. Parametric lognormal and Student-t runs include the parameter uncertainty in §3.6; bootstrap remains a reference without that adjustment.
3. Check whether the realized historical outcome lies in the band and report the measured coverage for every current bundled snapshot.
4. The validation report's parametric calibration cases pass only when coverage is 85–95% on **each** current snapshot. Values outside that range, missing snapshot results, and actual failures remain visible as failures. This threshold does not change to fit observed results.
5. The windows overlap and are not independent. Report their approximate count of independent outcomes and state that calibration does not cover model error.

Publish the result whatever it shows. A tool that admits where its bands were too narrow is more credible than one that shows nothing.

## 9. Citation policy

- The public methodology page cites **only sources that have been read in full**.
- Every method states its source. Current candidates (from [monte_carlo_research.md](monte_carlo_research.md) §6 and §7, to be read before citing):
  - Kitces articles on fat tails and sequence risk.
  - Bootstrap and VaR papers listed in research §6.
  - Rand book on parallel random number generation.
  - Textbooks: Glasserman, *Monte Carlo Methods in Financial Engineering*; Owen, *Monte Carlo theory, methods and examples*.
  - Stationary bootstrap: Politis & Romano (1994), *JASA* 89:1303–1313 [Checked reference]. Block length: Politis & White (2004) with the Patton, Politis & White (2009) correction [Checked reference].
  - Wilson interval: Wilson (1927) [Background; confirm the exact reference]. Continuity correction: Newcombe (1998) [cited by secondary sources].
  - Antithetic variates: Hammersley & Morton (1956) [cited by a secondary source; confirm].
- Each published result names the engine version, so readers can find the methodology version that produced it.

## 10. Verification log (2026-11-17)

| Item | Result | Change made |
|---|---|---|
| Lognormal mean/median/probability | Correct for log-return parameterization; standard GBM texts use a different μ | Notation warning, `log_mean` naming, validation V12 |
| Wilson interval | Confirmed; continuity correction exists for small samples | Sources added; correction not needed at N ≥ 10,000 |
| Quantile intervals | Confirmed binomial basis and normal-approximation ranks | Sources added; exact ranks for small interim N |
| Stationary bootstrap | Reference confirmed | Fixed L = 12 replaced by corrected automatic block-length selection |
| Student-t scaling | Confirmed √((ν − 2)/ν) | Sources added; note on joint distribution |
| Antithetic variates | Confirmed; only helps for monotone outputs | Drawdown and ruin flagged as not monotone; per-metric switch |
| Sobol in Rust | Crates exist (`sobol_burley`, `sobol`, `sobol-qmc`) | 2^16 limit of `sobol_burley` noted |
| Black-Scholes, Cholesky, annuity formula | Not re-checked online (standard results) | Still [Background] |

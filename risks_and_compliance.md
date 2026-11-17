# Risks and Compliance

*Status: 2026-11-17. This is not legal advice. No regulatory rule text was verified during research.*

Related: [architectural_design.md](architectural_design.md) ADR-014, [product_vision.md](product_vision.md) §7.

---

## 1. What "legal review" means here

A **legal review** means asking a lawyer who knows financial regulation to check, before the product goes public, whether it breaks any rules. It is a one-time check, not ongoing work.

**Why it matters for this product.** In many countries, giving people **investment advice** is a regulated activity that needs a license. A tool that tells people "option A is better for you" might count as advice. A tool that says "under these assumptions, here is the range of outcomes" usually sits on safer ground, but where exactly the line falls depends on the country.

**What the lawyer would check:**
1. **Advice rules:** does the product, as worded, count as regulated investment advice or a "financial promotion" in the countries where it is offered?
2. **Disclaimers:** is the "educational, not advice" wording enough, and where must it appear?
3. **Data licenses:** do the data sources' terms allow commercial use (see [data_sources.md](data_sources.md))?
4. **Terms of use and privacy policy:** what the site must publish, even though it collects no data.
5. **Liability:** what happens if someone loses money after using the tool, and how a company structure limits personal risk.

**When:** not needed to build the product, to show it on a CV, or to test it privately with friends. Needed **before a public launch, and before any monetization** (ads, subscriptions, paid features).

**How to do it cheaply:** a one-off consultation with a fintech-focused lawyer; a university law clinic; a startup incubator or accelerator that offers free legal hours.

**What is needed from you first:** the country (or countries) where you would launch and register the product ([open_questions.md](open_questions.md) D2). The rules to check depend on that answer.

## 2. Regulatory position

- Research found **no reliable FINRA or SEC rule text** on Monte Carlo projections ([monte_carlo_research.md](monte_carlo_research.md) §6). One page that made regulatory claims looked unreliable and was not used.
- Rules differ by country. Because any market can be a target, the product may be used in countries with different rules; the legal review should cover the launch country first and say how to handle users from elsewhere.
- Items to check if US users are targeted include FINRA Rule 2210 and the SEC Marketing Rule; other countries have their own equivalents.

## 3. Product rules until the legal review

1. **Educational framing.** Every results page shows: "Educational simulation. Results are hypothetical and depend on the assumptions shown. This is not investment advice."
2. **No advice wording.** Use "under these assumptions, option A has…". Never use "you should", "we recommend", "best investment" or "guaranteed".
3. **No specific securities.** Asset classes only (for example "global equity", "government bonds"), not funds or tickers.
4. **Assumptions always visible** next to the result.
5. **Simulation error vs. model error** stated next to every interval ([methodology.md](methodology.md) §5).
6. **No data collection,** so there are no personal-data obligations from inputs in v1. Recheck if accounts are added.

### Wording checklist for every UI string
- [ ] Does it imply a recommendation?
- [ ] Does it imply certainty or a guarantee?
- [ ] Does it state or link the assumptions?
- [ ] Would a non-expert read it as a prediction?

**Data attribution.** Show the attribution each data license requires, and FRED's notice that the product is not endorsed by the Federal Reserve Bank of St. Louis whenever FRED data is used ([data_sources.md](data_sources.md) §9).

## 4. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| 100,000 paths too slow on weaker devices | Medium | Medium | Progressive results; adaptive path count; early benchmarks on low-end hardware |
| Users read output as a prediction or advice | High | High | Wording rules; assumptions card; model agreement panel; disclaimer |
| Regulatory exposure | Unknown | High | Legal opinion before launch; educational framing |
| Data license forbids redistribution | **High** (confirmed for several popular sources) | High | Bundle only commercially licensed series; user assumptions and uploads for everything else (ADR-010, ADR-015, ADR-016) |
| No open equity history means a weak default experience | High | Medium | Good assumption wizard with guidance; search for licensed data; budget for licensing later |
| Users enter unrealistic assumptions | High | Medium | Ranges, warnings, links to published market assumptions, "results are only as good as inputs" note |
| Engine bug produces wrong numbers | Medium | High | Validation suite; Python reference; public validation page |
| Garbage inputs give confident nonsense | High | Medium | Data-based defaults; range checks; warnings for implausible inputs |
| Scope creep delays launch | High | Medium | v1 = one template, two models |
| Free competitors make it look redundant | Medium | Low (CV) / High (product) | Differentiate on validation, model comparison and reproducibility |
| Browser differences (workers, WASM) | Low | Medium | No shared memory (ADR-003); cross-browser tests |
| Share links expose inputs | Medium | Low | Inputs in URL fragment; warning in UI |

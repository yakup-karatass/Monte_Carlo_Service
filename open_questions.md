# Open Questions

*Status: updated 2026-11-17. Record each answer here with its date, then update the affected documents.*

## 1. Decisions from the project owner

| # | Question | Answer (2026-11-17) | Consequence |
|---|---|---|---|
| D1 | Primary target user | **Individual investors: people who want to invest in something.** | Templates and wording aimed at individuals; small-business capital projects stay a later template ([product_vision.md](product_vision.md)) |
| D3 | Which markets first | **Any market can be first.** | Market- and currency-agnostic engine (ADR-017); user-entered assumptions and data uploads so every market works (ADR-015, ADR-016); see [data_sources.md](data_sources.md) |
| D4 | CV piece or product | **Both: a real product that is also shown on the CV.** | Commercial use matters, so only commercially licensed data can be bundled (ADR-010); legal check needed before launch |

## 2. Decisions still open

| # | Question | Why it matters | Affects |
|---|---|---|---|
| D2 | Where will the product be offered and run from? (Which country do you live in, and would you register a company there?) | Decides which laws apply, and so what the legal check covers. See [risks_and_compliance.md](risks_and_compliance.md) §1 | Risks, wording, launch plan |
| D2b | Will you do the legal check before public launch? | A product used by real investors can fall under investment-advice rules | Launch date |
| D5 | Final product name | Branding, domain; "RiskLens" is a placeholder | Product vision |
| D6 | Hosting provider (GitHub Pages, Cloudflare Pages, other) | Deployment setup | Architecture §11 |
| D7 | Open-source license for the code, or closed source | For a product, a fully open license lets anyone copy it; for a CV, open code is a strong signal. Options: open core, source-available, or open with a separate brand | README |
| D8 | Budget for licensed market data later | Needed for a bundled historical bootstrap in many markets | Data sources §4 |

## 3. Technical questions to resolve by experiment

| # | Question | How to resolve |
|---|---|---|
| T1 | Actual time for 100,000 paths on a mid-range laptop and a phone | Phase 2 benchmark |
| T2 | ChaCha8 or xoshiro256++ for per-batch streams | Benchmark both; golden vectors either way |
| T3 | Which charting library renders histograms and fan charts smoothly | Prototype with 100,000 values |
| T4 | Bootstrap block length | Automatic selection with the 2009 correction; show sensitivity |
| T5 | Does antithetic sampling help each headline metric? | Validation V9; expected not to help drawdown |
| T6 | Does SIMD (`+simd128`) speed up the engine? | Benchmark; reported results are mixed |
| T7 | WebAssembly loading inside module workers with wasm-bindgen | Phase 2 prototype (not checked online) |

## 4. Research follow-ups

| # | Item | Status |
|---|---|---|
| R1 | Data source licenses | **Done for 7 sources** ([data_sources.md](data_sources.md) §2). Still to check: IMF, OECD, national statistics offices, exchanges |
| R1b | Find a commercially licensed equity total-return series (any market) | Open, important for the bundled bootstrap |
| R1c | Reuse terms of published capital market assumptions (J.P. Morgan, Capital Group, others) | Open; until then link only |
| R2 | Rust Sobol implementation | **Done:** `sobol_burley` (2^16 limit), `sobol`, `sobol-qmc` exist; quality not checked |
| R3 | Read the bootstrap/VaR papers, Kitces articles and formula sources in full before citing | Not started |
| R4 | Primary regulatory text for the chosen country (after D2) | Not started |
| R5 | Browser support for module workers and transferables | **Done** (supported); WASM-in-worker still to prototype |
| R6 | Confirm the CII 56% figure (only if construction is cited) | Not started |
| R7 | Hands-on review of the closest free competitors | Not started (Phase 0) |

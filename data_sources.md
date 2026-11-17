# Data Sources

*Status: revised 2026-11-17 after a web check of licenses. Findings are from search summaries; read each source's current terms in full before relying on them.*

Related: [architectural_design.md](architectural_design.md) ADR-010, ADR-015, ADR-016; [methodology.md](methodology.md) §7.

---

## 1. The core problem

The product is meant to be a **commercial product** usable for **any market**. The license check found:

- **No free, openly licensed dataset of monthly total returns covering many countries.**
- The well-known free sources are either **non-commercial only**, have **no stated license**, or depend on **licensed index data** (MSCI, S&P, Bloomberg, CRSP) that the publisher cannot sublicense.

So the product cannot simply bundle "historical returns for every market". The data strategy below works around this.

## 2. License findings by source [Sourced]

| Source | Content | License finding | Usable in a commercial product? |
|---|---|---|---|
| [Kenneth French Data Library](https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html) | US and international factor and portfolio returns | Free to access; no clear redistribution terms found. Underlying data come from MSCI (1975–2006), Bloomberg (2007–present), CRSP and Compustat, whose licenses may govern reuse ([CASRAI guide](https://casrai.org/guides/kenneth-french-data-library)) | **Not without permission.** Don't bundle |
| [FRED](https://fred.stlouisfed.org/docs/api/terms_of_use.html) | Rates, inflation, some indexes | Series can be owned by third parties. Copyrighted series (marked "Copyright" in their notes) need the owner's permission for anything beyond personal use; for commercial use, express written permission is needed before redistribution ([FRED legal](https://fred.stlouisfed.org/legal)). Apps must state they are not endorsed by the St. Louis Fed | **Public-domain series only**, with attribution and the non-endorsement notice. Check each series |
| [JST Macrohistory Database](https://www.macrohistory.net/database/) | Total returns for equities, housing, bonds and bills, 16–18 advanced economies, 1870 onwards, **annual** | Free for **non-commercial** use with attribution; sharing only under the same license (described as CC BY-NC-SA 4.0) | **No.** Non-commercial. Ask the authors if commercial use is wanted |
| [Shiller online data](https://dcmpx.remotevs.com/edu/yale/econ/www/PL/~shiller/data.htm) | US stocks (price, dividends, earnings), CPI, rates, monthly since 1871 | No explicit license from Shiller. The [DataHub mirror](https://datahub.io/core/s-and-p-500) licenses its own packaging under ODC-PDDL but states there is no license statement for the original data. S&P index levels are licensed by S&P Dow Jones Indices | **Unclear.** Don't bundle without written permission |
| [World Bank Open Data](https://datacatalog.worldbank.org/public-licenses) | Inflation and macro data for most countries, mostly **annual** | Default license CC BY 4.0, which allows commercial use with attribution; some datasets have other licenses; dataset terms add binding conditions ([terms](https://www.worldbank.org/en/about/legal/terms-of-use-for-datasets)) | **Yes, per dataset**, with attribution. Check each series' license label |
| [Yahoo Finance](https://legal.yahoo.com/us/en/yahoo/terms/product-atos/finance/index.html) | Prices for many markets | Terms restrict redistribution and automated extraction; the yfinance project says the API is for personal use only | **No** |
| [Kaggle global indices](https://www.kaggle.com/datasets/guillemservera/global-stock-indices-historical-data) | Many indices, price only | CC BY-NC 4.0, built from Yahoo prices | **No** |
| Index providers (MSCI, S&P, FTSE) | Global total-return indices | Commercial licenses; prices not found | **Yes, if licensed.** Possible later, once there is revenue |

Not yet checked: IMF data terms, OECD data terms, national statistics offices, national stock exchanges.

**How these findings are applied in the development build (iterations 2–3).** The Ken French Data Library is used despite the finding above, but only as **development-only** data (recorded as `licenseStatus: "development-only"` in each snapshot asset, §7): the Fama/French research factors file gives `Mkt-RF + RF`, the CRSP value-weighted US market total return at **month end**, from 1926-07, and `RF`, 1-month T-bill returns. The file is served over plain HTTP only, so the pipeline pins its SHA-256 (data-pipeline/README.md, SEC-04). Shiller's long rate (DataHub mirror) is used, also development-only, as the 10-year Treasury proxy before 1962. FRED `DGS10`, `DTB3` and `CPIAUCSL`/`CPIAUCNS` are public-domain series. None of the development-only series may ship in a commercial release without permission.

## 3. Capital market assumptions [Sourced]

Several asset managers publish yearly expected returns, volatilities and correlations by asset class: [J.P. Morgan LTCMA](https://am.jpmorgan.com/lu/en/asset-management/institutional/insights/portfolio-insights/ltcma/executive-summary/) (downloadable in a chosen currency), [Capital Group](https://www.capitalgroup.com/offshore/en/investments/capabilities/capital-market-assumptions.html) (20-year), [Voya](https://advisors.voya.com/insights/market-outlook/capital-market-assumptions-2026) (10-year), [T. Rowe Price](https://www.troweprice.com/institutional/us/en/insights/articles/resources/capital-market-assumptions.html), [Fidelity International](https://www.fidelity.com.au/macro/global-macro-views/asset-allocation-perspectives/capital-market-assumptions/) (10-year).

- They suit the **parametric models** directly (expected return, volatility, correlation), and they are **forward-looking**, which historical averages are not.
- Horizons differ (10 vs. 20 years), so compare only like with like. J.P. Morgan says its assumptions are not meant for short-term tactical decisions.
- **Reuse terms were not found.** Do not copy their numbers into the product. Link to them and let the user enter the values, or ask the publisher for permission.

## 4. Data strategy (accepted)

Four layers. The engine is market-agnostic; it only needs returns or parameters.

1. **User-entered assumptions (always available, any market).** The user enters expected return, volatility and correlations per asset, or picks a preset. Presets come only from sources whose license allows it. Links to the capital market assumption publishers help users find credible values. Nothing is redistributed. (ADR-016)
2. **Bring your own data (any market).** The user uploads a CSV of historical monthly returns (from their broker, a data vendor they subscribe to, or their own records). It is parsed and used **only in the browser**, so the product redistributes nothing and the privacy model is unchanged. The user is responsible for their own data license. (ADR-015)
3. **Bundled open data.** Only series with a verified license that allows commercial redistribution: FRED public-domain series, World Bank CC BY 4.0 series, and others found later. Each series records its license in the snapshot. (ADR-010)
4. **Licensed data (later).** Commercial index data for a bundled historical bootstrap across markets, once there is revenue to pay for it.

**Bundled development snapshots (iterations 2–3).** Two lineages are current (data-pipeline/README.md):
- `2026-11-17-1df7c2`, month-end data 1962-02 to 2025-09 (Ken French equity, FRED DGS10 bonds, FRED DTB3 cash, CPIAUCSL).
- `2026-11-17-221ae6`, long history 1926-07 to 2025-09 (Ken French equity and 1-month bills, Shiller long-rate bond proxy before 1962 then DGS10, CPIAUCNS). Includes the 1929–1932 crash and 1940s inflation. **This is the default snapshot since iteration 3 (D7):** it is flagged `isDefault: true` in `data/manifest.json`, because its longer history gave far better calibrated ranges (90% bands held 92–95% of outcomes versus 65–67% on 1962–2025). The 1962–2025 snapshot stays available. Its pre-1962 bond risk is understated (smoothed proxy).

**Beginner presets (iteration 3, D8).** `data/presets-2026-11-17-221ae6.json` (contract `PresetSet`, linked from the manifest entry by `presetsFile`) gives cautious / middle / hopeful assumptions for stocks, bonds and cash, derived from the default snapshot by `python build.py presets` (`data-pipeline/mcdata/presets.py`):
1. For each asset, every overlapping 20-year (240-month) window (952 windows) and its compound annual growth `g = exp(12·mean(ln(1+r))) − 1`.
2. cautious / middle / hopeful = 25th / 50th / 75th percentile of `g` (linear interpolation). 20 years matches a typical beginner horizon; quartiles (not 5th/95th) keep the "cautious" level a realistic planning case rather than a worst case, which the simulation's own spread already covers.
3. Volatility: one value per asset from the whole period, shared by the three levels (volatility is estimated far more precisely than the mean, and keeping it fixed means the levels differ only in growth). Correlation of monthly log returns over the whole period.
4. Each `g` is converted to the expected **arithmetic** annual return the engine takes (inverse of `arithmeticToMonthlyLog`, app/src/sim/convert.ts), so a lognormal run reproduces the window's compound growth exactly. Rounded to 4 decimals. Nominal (before inflation and fees).
5. Percentiles are taken per asset independently: the cautious stock period and the cautious bond period are different years.

Result (nominal arithmetic return / annual volatility): stocks 10.25% / 12.70% / 15.03%, vol 20.86%; bonds 2.97% / 4.48% / 8.08%, vol 6.61%; cash 1.45% / 3.27% / 6.14%, vol 0.89%; correlations stocks–bonds 0.06, stocks–cash −0.01, bonds–cash 0.13. The file carries the mandatory disclosure "Based on US history only … other markets and the future can be very different. These are not forecasts." Because the presets are derived from development-only series they are **development-only** too, and they are higher than many current forward-looking capital market assumptions (§3); a commercial release needs cleared data or a different source. The checksum rule is the snapshots' rule (§6).

**Gap to close in Phase 0:** a bundled historical **equity total-return** series with a commercial-friendly license was not found for any market. Until it is, the bootstrap model runs on user-uploaded data, and the default experience uses the parametric model with user-entered or permitted preset assumptions.

## 5. Currency

- "Every market" means users invest in their own currency, sometimes in foreign assets.
- v1: all inputs and outputs in one currency chosen by the user; returns are assumed to be already in that currency.
- Later: foreign assets need exchange-rate returns as an extra simulated factor (correlated with the asset). Requires FX data with a suitable license.
- Inflation per country: World Bank series are mostly annual; convert to a monthly rate (assume even spread through the year) and say so on the assumptions card.

## 6. Snapshot format (bundled data and user uploads)

Each bundled snapshot is immutable and named `snapshot-<YYYY-MM-DD>-<short-hash>.json`.

```json
{
  "snapshotId": "2026-12-01-a1b2c3",
  "createdAt": "2026-12-01T00:00:00Z",
  "frequency": "monthly",
  "period": { "start": "1990-01", "end": "2026-10" },
  "assets": [
    {
      "id": "us_treasury_10y_tr",
      "label": "US 10-year Treasury (total return, derived)",
      "source": { "name": "...", "url": "...", "retrieved": "2026-12-01",
                  "license": "Public domain", "licenseUrl": "...", "attribution": "..." },
      "transform": "monthly total return derived from yields; method ...",
      "returns": [0.0031, -0.0012]
    }
  ],
  "inflation": { "source": { "...": "..." }, "values": [0.0012, 0.0008] },
  "checksumSha256": "..."
}
```

User uploads are converted to the same in-memory structure, with `source.name = "User upload"`, the file name, and a checksum. Results based on an upload say so, and the share link warns that others need the same file to reproduce the result.

A `manifest.json` lists all bundled snapshots with ID, period, assets and status (`current`, `superseded`). Superseded snapshots stay available so old reports can be reproduced.

## 7. Pipeline for bundled data

`data-pipeline/` scripts:
1. **Fetch** raw files and record the retrieval date. Save the license text in `data-pipeline/licenses/`.
2. **Transform** to monthly decimal total returns aligned on the same months; record every step.
3. **Check:** no gaps or duplicates; values within sanity ranges (a monthly return between −60% and +60%); spot-check known months against published figures.
4. **Write** the snapshot, compute its checksum, update the manifest.

**Rule:** a series is bundled only if its saved license explicitly allows commercial redistribution.

## 8. CSV upload format (v1)

```
date,asset_1,asset_2,inflation
2005-01,0.0123,-0.0031,0.0018
```
- `date` as YYYY-MM; returns and inflation as decimal monthly returns; total returns expected.
- Validation in the browser: sorted dates, no gaps, numeric values, sanity ranges, at least 10 years recommended for the bootstrap (warning if shorter).
- Optional: an upload of price levels, converted to returns, with a warning that price-only data understate returns if dividends are excluded.

## 9. Display in the product

- The assumptions card names the data: snapshot ID and sources, "user upload: filename", or "user-entered assumptions".
- Attribution text required by licenses (for example "Data source: World Bank Open Data (CC BY 4.0)" and FRED's non-endorsement notice) is shown wherever the data is used.
- A result without a data reference is not allowed (enforced by the `RunResult` type).

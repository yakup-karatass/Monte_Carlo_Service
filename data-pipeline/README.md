# Data pipeline

Builds the bundled, immutable data snapshots in `app/public/data/` (data_sources.md §6–7, ADR-010).
Python 3.10, standard library only (`pytest` for tests).

```
python build.py all                     # fetch raw files into raw/<date>[-n]/ (gitignored) + license pages, then build
python build.py build                   # rebuild the default recipes (monthend, long) from the latest raw dir (offline)
python build.py build --recipe shiller-average --raw raw/2026-11-17   # rebuild an iteration-1 snapshot
python build.py presets                 # beginner presets (D8) from the manifest's default snapshot (offline)
python -m pytest -q                     # tests for transforms, checks, recipes, fetch helpers and snapshot writing
python samples/make_samples.py          # synthetic CSVs for testing the upload parser
python samples/malicious/make_malicious.py   # hostile CSVs; app/src/data/security.test.ts expects each to be rejected
```

A fetch never overwrites an earlier raw directory (`raw/2026-11-17-2/` etc.), so older snapshots stay
reproducible byte for byte (checked: `shiller-average` on `raw/2026-11-17` rebuilds `2026-11-17-1fbb07` exactly).

## Snapshots and lineages (iteration 2)

| Snapshot | Recipe | Lineage | Status | Period | Months | Replay windows 10y / 20y / 30y |
|---|---|---|---|---|---|---|
| `2026-11-17-207ebd`, `2026-11-17-1fbb07` | shiller-average | default | superseded | 1953-05..2023-06 | 842 | 723 / 603 / 483 |
| `2026-11-17-1df7c2` | monthend | default | **current** | 1962-02..2025-09 | 764 | 645 / 525 / 405 |
| `2026-11-17-221ae6` | long | long-history | **current** | 1926-07..2025-09 | 1191 | 1072 / 952 / 832 |

A new build supersedes only older snapshots of its own lineage (`lineage.json`, pipeline-side), so the
default and the long-history snapshot are both `current`. The long-history description starts with
"Long history". Windows = overlapping monthly-start windows, `months - 12*horizon + 1`.

Why the periods end in 2025-09: CPIAUCSL/CPIAUCNS have no October 2025 value (not published during the
2025 federal shutdown). The snapshot is cut before the gap instead of filling it.
Why `monthend` starts in 1962-02: DGS10 (daily 10-year yields) starts 1962-01-02.

## Default snapshot and beginner presets (iteration 3)

- **Default (D7):** the current snapshot of the `long-history` lineage (`DEFAULT_LINEAGE` in `build.py`) is flagged
  `"isDefault": true` in `manifest.json` (`mcdata/presets.py: mark_default`, re-applied on every build). The app's
  `defaultSnapshot()` (app/src/data/snapshots.ts) picks it; without a flag it falls back to the first current entry.
- **Presets (D8):** `python build.py presets` derives `presets-<snapshotId>.json` (contract `PresetSet`) from the
  default snapshot and links it from the manifest entry as `"presetsFile"`. Method: 25th / 50th / 75th percentile of
  the compound growth of all overlapping 20-year windows per asset, whole-period volatility and log-return
  correlation, converted to the arithmetic annual return the engine expects (details and numbers:
  data_sources.md §4). Deterministic; `tests/test_presets.py` checks the bundled file equals a fresh derivation.
  The file is rewritten (not immutable like snapshots) because it is a pure function of an immutable snapshot and
  the method code; the build prints `CHANGED` if the bytes differ.

## Sources (licenses recorded truthfully in each asset's `source` / `licenseStatus`)

| Asset id | monthend (default) | long (history) |
|---|---|---|
| `us_equity` | Ken French Data Library, Fama/French 3 factors, `Mkt-RF + RF` (CRSP value-weighted US market, month-end, dividends included). **development-only**: no license stated, copyright Fama and French, computed from CRSP data | same, from 1926-07 |
| `us_treasury_10y` | FRED `DGS10` daily, last value of each month; par-bond formula. cleared (public domain, citation requested) | Shiller long rate (DataHub file) before 1962-02, then DGS10 month-end. **development-only** |
| `us_tbill_3m` | FRED `DTB3` daily, month-end discount rate converted to the investment yield. cleared | Fama/French `RF` (1-month bills: Ibbotson to 2024-05, ICE BofA after). **development-only** |
| inflation | FRED `CPIAUCSL` (SA) | FRED `CPIAUCNS` (NSA, from 1913) |

The Ken French file is only served over plain HTTP (the HTTPS URL answers 404, rechecked 2026-11-18). The zip
must contain exactly the expected member and is size-limited when unpacked; the build spot-checks known months
(Oct 1987, 1929, 1931, 1933, 2008).

### Download integrity (SEC-04)

- Every raw file has an expected SHA-256 in `PINNED_SHA256` (`mcdata/sources.py`); the values are the inputs of
  the current snapshots (`raw/2026-11-17-2/`). `fetch` downloads everything first and writes nothing if a check fails.
- **HTTPS sources** (FRED, GitHub): a changed file stops the fetch. FRED publishes new months, so a refresh
  normally changes them: review the new files, run `python build.py fetch --accept-changed`, and update the pins
  it prints in the same change.
- **Plain-HTTP sources** (`PLAIN_HTTP_SOURCES`, only the Ken French zip): HTTPS is tried first; the HTTP bytes are
  accepted only if they match the pin, **even with `--accept-changed`**. To take a new version, verify it
  independently (download it on a second network, compare with the previous file month by month), then edit the
  pin by hand. The HTTP license page is pinned too; a changed copy is not written over the saved one.
- Redirects from HTTPS to HTTP are refused (`_NoDowngradeRedirect` in `mcdata/fetch.py`).
- GitHub raw files come from a fixed commit (`DATAHUB_SP500_COMMIT`), not the `main` branch.
- Raw files stay out of git (`raw/` is gitignored, and their redistribution terms are unclear); rebuilds
  from an existing raw directory are offline and byte-identical (checked 2026-11-18 for `1df7c2`, `221ae6`, `1fbb07`).

### Equity sources searched (2026-11-17)

- **FRED**: `SP500` covers only the last 10 years and is S&P copyrighted; Wilshire indexes were removed
  from FRED in 2024; no long open total-return equity series exists there.
- **Shiller / DataHub** (`datasets/s-and-p-500`): monthly AVERAGE prices (the iteration-1 problem); no
  license for the data.
- **Ken French Data Library**: month-end CRSP total market return since 1926, free, no open license.
  **Chosen** (best quality; development-only).
- **github.com/SteelCerberus/us-market-data**: daily S&P 500 with dividends since 1885, MIT on the repo,
  but the data come from Yahoo Finance, billschwert.com and Shiller, whose terms MIT cannot relicense.
  Used only as a cross-check: month-end vol 14.7% (1953-2023), Oct 1987 -21.5%, 2008 -36.8%, close to
  the CRSP numbers.
- Damodaran (annual only), OECD share prices (monthly averages), World Bank (annual): not suitable.
- No source with an open license *and* month-end equity total returns was found.

### Old vs new (whole snapshot periods)

| | old 1fbb07 (Shiller avg, 1953-2023) | new 1df7c2 (month-end, 1962-2025) | long 221ae6 (1926-2025) |
|---|---|---|---|
| Equity vol / yr | 12.2% | 15.5% (15.1% on 1953-05..2023-06) | 18.4% |
| Equity lag-1 autocorrelation | +0.22 | +0.04 | +0.09 |
| Oct 1987 / Nov 1987 | -11.9% / -12.3% | -22.6% / -7.4% | same |
| 2008 calendar year | -39.2% | -36.7% | same |
| 10y Treasury vol / yr | 6.4% | 7.8% | 6.4% (pre-1962 proxy is smooth) |
| 10y Treasury lag-1 autocorrelation | +0.32 | +0.10 | +0.12 |
| 2022 10y Treasury | -14.9% | -16.4% | same |

## Methods (iteration 1, recipe shiller-average; all approximations, exact text in each asset's `transform`)

- **Equity:** `r_t = (P_t + D_t/12) / P_{t-1} − 1`, P = monthly average price, D = annualised dividend.
  Averaging smooths returns (lower volatility, lag-1 autocorrelation ≈ 0.2).
- **10-year Treasury:** constant-maturity par bond: coupon `y_{t-1}`, repriced at `y_t` with
  10 − 1/12 years left, semiannual coupons; `r_t = P − 1 + y_{t-1}/12`.
- **T-bills:** `r_t = TB3MS_{t-1} / 1200`.
- **Inflation:** `CPI_t / CPI_{t-1} − 1` (seasonally adjusted).
- Series are aligned on their common period with no gap filling; values are rounded to 6 significant digits.

Iteration-2 recipes (`mcdata/recipes.py`): month-end values are the last valid daily FRED observation of
each month (the month of retrieval is dropped as incomplete); bonds use the same par-bond formula on
month-end yields; T-bills: `price = 1 - d*91/360`, `r_t = (1/price)^((365.25/12)/91) - 1` with `d` the
previous month-end DTB3 rate; equity `r_t = (Mkt-RF + RF)/100`.

## Checks (build fails if any fails)

No gaps/duplicates, lengths match, monthly returns within ±60 %, inflation within ±8 % (July 1946,
end of price controls, is +5.9 %), known-month spot checks per recipe (Oct/Nov 1987, Oct 2008, 2008, 1995,
bonds 1982/2022, T-bills 1981/2013, CPI 1980 and Nov 2008; long history also Oct 1929, 1931, 1933, CPI
1932/1946) and long-run plausibility bounds. See `spot_checks` / `stat_bounds` in `mcdata/recipes.py`.

## Snapshot files

`snapshot-<YYYY-MM-DD>-<hash6>.json`, where hash6 comes from the data content. Files are never
overwritten; a new build with different data adds a new file and marks older manifest entries of the
same lineage `superseded`.

**Checksum rule** (also in `app/src/data/snapshots.ts`): `checksumSha256` is the SHA-256 of the
file's exact bytes with the checksum's own 64 hex characters replaced by `0`s. Files are ASCII.

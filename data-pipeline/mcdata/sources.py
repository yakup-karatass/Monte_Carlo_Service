"""Source registry: where each raw file comes from and its license, recorded truthfully.

DEVELOPMENT NOTE: the equity series (Shiller data via DataHub) has no stated
license for the original data and S&P index levels are S&P Dow Jones Indices
data. The owner allowed it for development only; docs/data_sources.md section 7
forbids bundling it in a commercial release without written permission.
"""

FRED_NOTICE = (
    "This product uses data from FRED(R), Federal Reserve Bank of St. Louis, "
    "but is not endorsed or certified by the Federal Reserve Bank of St. Louis."
)
FRED_LEGAL_URL = "https://fred.stlouisfed.org/legal/"
# GitHub raw files are fetched from a fixed commit, not the mutable `main` branch (SEC-04).
# 87a2284 (2026-11-01) is the commit whose files match the raw/2026-11-17* downloads byte for byte.
DATAHUB_SP500_COMMIT = "87a2284276f79d75041c71c8f6d9f2aa1c965e84"
DATAHUB_RAW = f"https://raw.githubusercontent.com/datasets/s-and-p-500/{DATAHUB_SP500_COMMIT}"

FRED_LICENSE = "Public Domain: Citation Requested (label on the FRED series page; FRED terms of use apply)"

SOURCES = {
    "sp500": {
        "url": f"{DATAHUB_RAW}/data/data.csv",
        "file": "sp500.csv",
        "info": {
            "name": "S&P 500 price and dividend (Robert Shiller data, DataHub 'datasets/s-and-p-500' packaging)",
            "url": "https://github.com/datasets/s-and-p-500",
            "license": (
                "ODC-PDDL-1.0 applies to the DataHub packaging only; the original Shiller data has no "
                "stated license, and S&P 500 index levels are S&P Dow Jones Indices data. "
                "Development use only: not cleared for commercial redistribution."
            ),
            "licenseUrl": "https://opendatacommons.org/licenses/pddl/1-0/",
            "attribution": (
                "Robert J. Shiller, online data (http://www.econ.yale.edu/~shiller/data.htm), "
                "via DataHub / github.com/datasets/s-and-p-500."
            ),
        },
    },
    "sp500_datapackage": {
        "url": f"{DATAHUB_RAW}/datapackage.json",
        "file": "sp500_datapackage.json",
    },
    "GS10": {
        "url": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=GS10",
        "file": "GS10.csv",
        "info": {
            "name": "Board of Governors of the Federal Reserve System (US), Market Yield on U.S. Treasury "
            "Securities at 10-Year Constant Maturity [GS10], retrieved from FRED",
            "url": "https://fred.stlouisfed.org/series/GS10",
            "license": FRED_LICENSE,
            "licenseUrl": FRED_LEGAL_URL,
            "attribution": "Board of Governors of the Federal Reserve System (US), GS10, via FRED. " + FRED_NOTICE,
        },
    },
    "TB3MS": {
        "url": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=TB3MS",
        "file": "TB3MS.csv",
        "info": {
            "name": "Board of Governors of the Federal Reserve System (US), 3-Month Treasury Bill Secondary "
            "Market Rate, Discount Basis [TB3MS], retrieved from FRED",
            "url": "https://fred.stlouisfed.org/series/TB3MS",
            "license": FRED_LICENSE,
            "licenseUrl": FRED_LEGAL_URL,
            "attribution": "Board of Governors of the Federal Reserve System (US), TB3MS, via FRED. " + FRED_NOTICE,
        },
    },
    "CPIAUCSL": {
        "url": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL",
        "file": "CPIAUCSL.csv",
        "info": {
            "name": "U.S. Bureau of Labor Statistics, Consumer Price Index for All Urban Consumers: All Items "
            "in U.S. City Average, seasonally adjusted [CPIAUCSL], retrieved from FRED",
            "url": "https://fred.stlouisfed.org/series/CPIAUCSL",
            "license": FRED_LICENSE,
            "licenseUrl": FRED_LEGAL_URL,
            "attribution": "U.S. Bureau of Labor Statistics, CPIAUCSL, via FRED. " + FRED_NOTICE,
        },
    },
}

FRENCH_LICENSE = (
    "No license stated. Kenneth R. French Data Library, copyright Eugene F. Fama and Kenneth R. French; "
    "returns are computed from CRSP data (CRSP is licensed by the University of Chicago Booth School). "
    "Free to download; development use only, not cleared for commercial redistribution."
)


def _fred_daily(series_id: str, title: str, owner: str) -> dict:
    return {
        "url": f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}",
        "file": f"{series_id}.csv",
        "info": {
            "name": f"{owner}, {title} [{series_id}], retrieved from FRED",
            "url": f"https://fred.stlouisfed.org/series/{series_id}",
            "license": FRED_LICENSE,
            "licenseUrl": FRED_LEGAL_URL,
            "attribution": f"{owner}, {series_id}, via FRED. " + FRED_NOTICE,
        },
    }


# Iteration 2 sources (month-end data).
SOURCES.update({
    # The HTTPS endpoint answers 404 (checked 2026-11-17 and again 2026-11-18); plain HTTP is the only
    # working URL. Integrity (SEC-04): fetch.py tries HTTPS first, and accepts the plain-HTTP bytes only
    # if they match PINNED_SHA256["french_factors"] below. A changed file is never accepted automatically.
    "french_factors": {
        "url": "http://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_Factors_CSV.zip",
        "file": "F-F_Research_Data_Factors_CSV.zip",
        "info": {
            "name": "Fama/French 3 Factors (monthly): market excess return Mkt-RF plus RF, Kenneth R. French Data Library",
            "url": "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html",
            "license": FRENCH_LICENSE,
            "attribution": (
                "Kenneth R. French Data Library, Fama/French 3 Factors, computed from CRSP data "
                "(Center for Research in Security Prices, University of Chicago Booth School of Business)."
            ),
        },
    },
    "DGS10": _fred_daily(
        "DGS10",
        "Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity, Quoted on an Investment Basis (daily)",
        "Board of Governors of the Federal Reserve System (US)",
    ),
    "DTB3": _fred_daily(
        "DTB3",
        "3-Month Treasury Bill Secondary Market Rate, Discount Basis (daily)",
        "Board of Governors of the Federal Reserve System (US)",
    ),
    "CPIAUCNS": {
        "url": "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS",
        "file": "CPIAUCNS.csv",
        "info": {
            "name": "U.S. Bureau of Labor Statistics, Consumer Price Index for All Urban Consumers: All Items "
            "in U.S. City Average, not seasonally adjusted [CPIAUCNS], retrieved from FRED",
            "url": "https://fred.stlouisfed.org/series/CPIAUCNS",
            "license": FRED_LICENSE,
            "licenseUrl": FRED_LEGAL_URL,
            "attribution": "U.S. Bureau of Labor Statistics, CPIAUCNS, via FRED. " + FRED_NOTICE,
        },
    },
})
# Shiller's long rate (DataHub file) is used as the pre-1962 bond proxy in the long-history snapshot.
SHILLER_LONG_RATE_INFO = {
    "name": "Long-term US government bond yield from Robert Shiller's data (DataHub 'datasets/s-and-p-500'), "
    "spliced with FRED DGS10 month-end yields from 1962",
    "url": "https://github.com/datasets/s-and-p-500",
    "license": (
        "Before 1962: Shiller data, no stated license (DataHub packaging ODC-PDDL-1.0); from 1962: FRED DGS10, "
        + FRED_LICENSE + ". Development use only because of the Shiller part."
    ),
    "licenseUrl": "https://opendatacommons.org/licenses/pddl/1-0/",
    "attribution": (
        "Robert J. Shiller, online data, via DataHub; Board of Governors of the Federal Reserve System (US), "
        "DGS10, via FRED. " + FRED_NOTICE
    ),
}

# License texts saved next to the data (docs/data_sources.md section 7, step 1).
LICENSE_PAGES = {
    # opendatacommons.org returns 403 to urllib; a manually saved copy (via curl) is kept if this fails.
    "odc-pddl-1.0.html": "https://opendatacommons.org/licenses/pddl/1-0/",
    "datahub-s-and-p-500-README.md": f"{DATAHUB_RAW}/README.md",
    "datahub-s-and-p-500-datapackage.json": f"{DATAHUB_RAW}/datapackage.json",
    "fred-legal.html": "https://fred.stlouisfed.org/legal/",
    "fred-series-GS10.html": "https://fred.stlouisfed.org/series/GS10",
    "fred-series-TB3MS.html": "https://fred.stlouisfed.org/series/TB3MS",
    "fred-series-CPIAUCSL.html": "https://fred.stlouisfed.org/series/CPIAUCSL",
    "fred-series-DGS10.html": "https://fred.stlouisfed.org/series/DGS10",
    "fred-series-DTB3.html": "https://fred.stlouisfed.org/series/DTB3",
    "fred-series-CPIAUCNS.html": "https://fred.stlouisfed.org/series/CPIAUCNS",
    # HTTPS answers 404; the page has no license section, only a copyright line (Fama and French).
    "french-data-library.html": "http://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html",
}

TRANSFORMS = {
    "us_equity": (
        "Monthly nominal total return r_t = (P_t + D_t/12) / P_{t-1} - 1, where P is Shiller's monthly "
        "AVERAGE of daily S&P 500 closes (not month-end) and D the annualised dividend per share. "
        "Approximation: averaging smooths and lags sharp moves (e.g. Oct 1987 shows about -12% here "
        "and Nov 1987 another -12%, versus about -22% month-end to month-end in October) and understates "
        "monthly volatility (about 12% a year here versus about 15% from month-end data) and adds "
        "spurious lag-1 autocorrelation (about 0.2); dividends are "
        "spread evenly instead of paid on ex-dates; no fees, taxes or index-replication costs."
    ),
    "us_treasury_10y": (
        "Monthly nominal total return of a constant-maturity 10-year par bond, derived from yields: "
        "buy at the start of month t a par bond with coupon y_{t-1} (GS10, semiannual coupons), reprice "
        "it at y_t with 10 - 1/12 years left: r_t = P(c=y_{t-1}, y=y_t, n=10-1/12) - 1 + y_{t-1}/12. "
        "Approximation: GS10 is a monthly average of daily yields, not a month-end yield (this smooths "
        "returns and adds lag-1 autocorrelation of about 0.3); constant-maturity "
        "yields are interpolated by the Treasury; ignores the actual coupon of traded bonds, bid/ask, "
        "taxes and fees."
    ),
    "us_tbill_3m": (
        "Monthly nominal return r_t = TB3MS_{t-1} / 100 / 12: the 3-month T-bill rate known at the start "
        "of the month, earned for one month. Approximation: TB3MS is a monthly average on a discount "
        "basis (slightly below the investment yield) and no roll-down or price change is modelled."
    ),
    "inflation": (
        "Monthly CPI inflation pi_t = CPI_t / CPI_{t-1} - 1 from seasonally adjusted CPIAUCSL. "
        "Seasonal adjustment removes the within-year pattern; annual totals are close to the unadjusted index."
    ),
}

# Structured license status per asset (contract: SnapshotAsset.licenseStatus).
# "development-only": allowed by the owner for development, not cleared for a commercial release.
LICENSE_STATUS = {
    "us_equity": "development-only",
    "us_treasury_10y": "cleared",
    "us_tbill_3m": "cleared",
}

# Short, user-facing limitations shown with results (contract: SnapshotAsset.caveats).
# The numbers come from this snapshot's own statistics (see build.py output and README).
CAVEATS = {
    "us_equity": [
        "Built from monthly AVERAGE prices, not month-end prices. This smooths the series: monthly "
        "volatility is about 12% a year here versus about 15% from month-end data, and October 1987 "
        "shows about -12% instead of about -22%. Risk measured from this series is likely understated.",
        "Averaging adds lag-1 autocorrelation of about 0.2 that real month-end returns do not have.",
    ],
    "us_treasury_10y": [
        "Derived from monthly AVERAGE yields, not month-end yields. This smooths returns (lag-1 "
        "autocorrelation about 0.3), so bond risk measured from this series is likely understated.",
    ],
    "us_tbill_3m": [
        "Monthly average discount rate; slightly below the investment yield.",
    ],
}

ASSETS = [
    ("us_equity", "US equities (S&P 500 total return, derived)"),
    ("us_treasury_10y", "US 10-year Treasury (total return, derived from yields)"),
    ("us_tbill_3m", "US cash (3-month T-bills)"),
]


# Expected SHA-256 of every raw download (SEC-04). fetch.py compares each download with its pin:
# - HTTPS sources: a mismatch stops the fetch; `python build.py fetch --accept-changed` accepts it after
#   you have reviewed the new file (data sources such as FRED publish new months), and prints the new
#   hash so you can update this table in the same change.
# - Plain-HTTP sources (PLAIN_HTTP_SOURCES): a mismatch always stops the fetch, even with
#   --accept-changed. Verify a new file independently (e.g. download it on a second network, compare
#   with the previous file month by month), then edit the pin by hand.
# Values: the files in raw/2026-11-17-2/ (fetch_log.json), the inputs of snapshots 1df7c2 and 221ae6.
PINNED_SHA256 = {
    "sp500": "b797a3c8de4586af837b86a156b05f49be11ffab99e13171dae763b2a11bdf79",
    "sp500_datapackage": "a95a85e502934b41358b0b108cbae0f96b5feb56b0f86e1f6eb9ecc5b1f1b3d7",
    "GS10": "018e609eb98c52ec8d2cf0ea9f8e1450c24974c31cca455cc19717a77703af78",
    "TB3MS": "33fae406051a658c316580f8e8b5e461157e6663bc03b35648cc7cd3e89ee26b",
    "CPIAUCSL": "c9be2d4909ffd28d91f07df5d113151b0fe7ba602144ee6fd453d3bc8426efde",
    "french_factors": "b03d39e4bb253dda0f14893db3b78e64b40b8d6549a0fc0fd4111dae84c98618",
    "DGS10": "b9212adabc0b51a0e942c38a91dd4e61014d20c1ea83a26723e31024751b792d",
    "DTB3": "698b1436288c7168f02debfae53f7db9bffff3707bb4b1182d51bd1b741e95c8",
    "CPIAUCNS": "0e1fc35d62c4b76698418b4e6a8f259ca23407a52bf3f5971597afe0388cadfc",
}
# License pages served only over plain HTTP: a changed page is kept aside, never written over the copy.
PINNED_LICENSE_SHA256 = {
    "french-data-library.html": "dd48316327898aea2e3ad3dd070b34c3325ce3b25ced7f719245efd5ad36146a",
}
# Sources with no working HTTPS URL (checked by hand; see the comments above).
PLAIN_HTTP_SOURCES = {"french_factors"}
PLAIN_HTTP_LICENSE_PAGES = {"french-data-library.html"}

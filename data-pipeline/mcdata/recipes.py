"""Snapshot recipes: which raw files make which series, with labels, transforms, licenses and checks.

Each recipe belongs to a lineage. A new build supersedes only older snapshots of the same lineage
(data-pipeline/lineage.json), so the default and the long-history snapshot can both be current.

- "shiller-average" (lineage "default"): the iteration-1 recipe, kept so old snapshots can be rebuilt.
- "monthend" (lineage "default"): iteration 2, month-end equity (Ken French / CRSP) and month-end
  FRED daily yields. Replaces the monthly-average data as the default snapshot.
- "long" (lineage "long-history"): 1926 onwards for historical replay, with a documented pre-1962
  bond proxy. Development-only because of the equity, bond-proxy and cash sources.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Dict, List, Optional, Tuple

from . import transform as t
from .checks import SpotCheck
from .sources import CAVEATS, LICENSE_STATUS, SHILLER_LONG_RATE_INFO, SOURCES, TRANSFORMS

Read = Callable[[str], str]  # source key -> text of the raw file
Series = Dict[str, float]

# CPIAUCSL and CPIAUCNS have no October 2025 value (BLS did not publish it during the 2025
# federal shutdown). Snapshots end before the gap instead of filling it.
CPI_GAP_END = "2025-09"
DGS10_START_SWITCH = "1962-02"  # first month with a month-end DGS10 return


@dataclass
class AssetMeta:
    id: str
    label: str
    source: dict
    transform: str
    license_status: str
    caveats: List[str]


@dataclass
class Recipe:
    name: str
    lineage: str
    description: str
    series: Callable[[Read, str], Dict[str, Series]]  # (read, retrieval month) -> series incl. "inflation"
    assets: List[AssetMeta]
    inflation_source: dict
    spot_checks: List[SpotCheck]
    stat_bounds: Dict[str, Dict[str, Tuple[float, float]]]
    end: Optional[str] = None
    sources_used: List[str] = field(default_factory=list)


# ---------- shared pieces ----------

def _french(read: Read) -> Tuple[Series, Series]:
    return t.parse_french_factors(read("french_factors"))


def _dgs10_returns(read: Read, month: str) -> Series:
    return t.bond_total_returns(t.month_end(t.parse_fred_daily_csv(read("DGS10")), complete_before=month))


def _dtb3_returns(read: Read, month: str) -> Series:
    return t.tbill_returns_discount(t.month_end(t.parse_fred_daily_csv(read("DTB3")), complete_before=month))


EQUITY_FRENCH_TRANSFORM = (
    "Monthly nominal total return of the US stock market r_t = (Mkt-RF)_t + RF_t from the Fama/French "
    "factors file (Kenneth R. French Data Library): the value-weighted return of all CRSP firms listed on "
    "NYSE, AMEX and NASDAQ, month-end to month-end, dividends included when paid. Approximation of an "
    "investable index fund: no fees, taxes or trading costs; it is the broad market, not the S&P 500."
)
BOND_MONTHEND_TRANSFORM = (
    "Monthly nominal total return of a constant-maturity 10-year par bond, derived from month-end yields: "
    "y_t is the last daily DGS10 value of month t. Buy at the end of month t-1 a par bond with coupon "
    "y_{t-1} (semiannual coupons) and reprice it at y_t with 10 - 1/12 years left: "
    "r_t = P(c=y_{t-1}, y=y_t, n=10-1/12) - 1 + y_{t-1}/12. Approximation: constant-maturity yields are "
    "interpolated by the Treasury; ignores the coupons of traded bonds, bid/ask, taxes and fees."
)
TBILL_MONTHEND_TRANSFORM = (
    "Monthly nominal return of 3-month T-bills bought at the previous month-end: d = last daily DTB3 "
    "value (discount basis) of month t-1, price = 1 - d*91/360, r_t = (1/price)^((365.25/12)/91) - 1 "
    "(the investment yield, compounded to one month). Approximation: the bill is not actually sold "
    "after one month, so no price change from rate moves is modelled; ignores bid/ask."
)
INFLATION_SA = "Monthly CPI inflation pi_t = CPI_t / CPI_{t-1} - 1 from seasonally adjusted CPIAUCSL."
CPI_GAP_NOTE = (
    "The snapshot ends in September 2025 because the CPI for October 2025 was not published "
    "(2025 US federal government shutdown); the gap is not filled."
)

# ---------- recipe: iteration 1 (kept for reproducibility) ----------

def _series_shiller_average(read: Read, month: str) -> Dict[str, Series]:
    prices, dividends = t.parse_datahub_sp500(read("sp500"))
    return {
        "us_equity": t.equity_total_returns(prices, dividends),
        "us_treasury_10y": t.bond_total_returns(t.parse_fred_csv(read("GS10"))),
        "us_tbill_3m": t.tbill_returns(t.parse_fred_csv(read("TB3MS"))),
        "inflation": t.inflation_rates(t.parse_fred_csv(read("CPIAUCSL"))),
    }


SHILLER_AVERAGE = Recipe(
    name="shiller-average",
    lineage="default",
    description=(
        "US equities, 10-year Treasuries and T-bills with CPI inflation, monthly {start} to {end}. "
        "Development snapshot: the equity series is not cleared for commercial redistribution."
    ),
    series=_series_shiller_average,
    assets=[
        AssetMeta(aid, label, SOURCES[src]["info"], TRANSFORMS[aid], LICENSE_STATUS[aid], CAVEATS[aid])
        for (aid, label), src in zip(
            [
                ("us_equity", "US equities (S&P 500 total return, derived)"),
                ("us_treasury_10y", "US 10-year Treasury (total return, derived from yields)"),
                ("us_tbill_3m", "US cash (3-month T-bills)"),
            ],
            ["sp500", "GS10", "TB3MS"],
        )
    ],
    inflation_source=SOURCES["CPIAUCSL"]["info"],
    spot_checks=[
        SpotCheck("us_equity", "1987-10", -0.25, -0.08, "Oct 1987 crash"),
        SpotCheck("us_equity", "1987-11", -0.25, -0.05, "Nov 1987 (averaged prices lag the crash)"),
        SpotCheck("us_equity", "2008-10", -0.30, -0.12, "Oct 2008 crisis"),
        SpotCheck("us_equity", "2008", -0.50, -0.30, "2008 calendar year (S&P 500 TR about -37%)"),
        SpotCheck("us_equity", "1995", 0.20, 0.45, "1995 calendar year (S&P 500 TR about +38%)"),
        SpotCheck("us_treasury_10y", "2022", -0.25, -0.08, "2022 bond sell-off (10y Treasury about -16%)"),
        SpotCheck("us_treasury_10y", "1982", 0.20, 0.50, "1982 bond rally (10y Treasury about +30-40%)"),
        SpotCheck("us_tbill_3m", "1981", 0.12, 0.17, "1981 T-bills (about 14-15%)"),
        SpotCheck("us_tbill_3m", "2013", 0.0, 0.003, "2013 near-zero rates"),
        SpotCheck("inflation", "1980", 0.10, 0.15, "1980 CPI inflation (about 12.5% Dec/Dec)"),
        SpotCheck("inflation", "2008-11", -0.03, -0.005, "Nov 2008 CPI drop"),
    ],
    stat_bounds={
        "us_equity": {"geo_annual": (0.07, 0.13), "vol_annual": (0.10, 0.20)},
        "us_treasury_10y": {"geo_annual": (0.03, 0.08), "vol_annual": (0.04, 0.12)},
        "us_tbill_3m": {"geo_annual": (0.02, 0.07), "vol_annual": (0.0, 0.02)},
        "inflation": {"geo_annual": (0.02, 0.05), "vol_annual": (0.0, 0.03)},
    },
    sources_used=["sp500", "GS10", "TB3MS", "CPIAUCSL"],
)

# ---------- recipe: iteration 2 month-end default ----------

def _series_monthend(read: Read, month: str) -> Dict[str, Series]:
    mkt, _rf = _french(read)
    return {
        "us_equity": mkt,
        "us_treasury_10y": _dgs10_returns(read, month),
        "us_tbill_3m": _dtb3_returns(read, month),
        "inflation": t.inflation_rates(t.parse_fred_csv(read("CPIAUCSL"))),
    }


# Month-end figures (independent references): CRSP total market Oct 1987 about -22.5%,
# 2008 about -37%; S&P 500 TR 1995 +37.6%; 10y Treasury 2022 about -16%, 1982 about +30-40%.
MONTHEND_SPOT_CHECKS = [
    SpotCheck("us_equity", "1987-10", -0.26, -0.18, "Oct 1987 crash (month-end, about -22%)"),
    SpotCheck("us_equity", "1987-11", -0.12, -0.03, "Nov 1987 (about -7%)"),
    SpotCheck("us_equity", "2008-10", -0.22, -0.13, "Oct 2008 crisis (about -17%)"),
    SpotCheck("us_equity", "2008", -0.42, -0.32, "2008 calendar year (about -37%)"),
    SpotCheck("us_equity", "1995", 0.30, 0.40, "1995 calendar year (about +36%)"),
    SpotCheck("us_treasury_10y", "2022", -0.22, -0.10, "2022 bond sell-off (10y Treasury about -16%)"),
    SpotCheck("us_treasury_10y", "1982", 0.25, 0.50, "1982 bond rally (10y Treasury about +30-40%)"),
    SpotCheck("us_tbill_3m", "1981", 0.13, 0.17, "1981 T-bills (about 14-15%)"),
    SpotCheck("us_tbill_3m", "2013", 0.0, 0.003, "2013 near-zero rates"),
    SpotCheck("inflation", "1980", 0.10, 0.15, "1980 CPI inflation (about 12.5% Dec/Dec)"),
    SpotCheck("inflation", "2008-11", -0.03, -0.005, "Nov 2008 CPI drop"),
]

MONTHEND = Recipe(
    name="monthend",
    lineage="default",
    description=(
        "US stock market, 10-year Treasuries and T-bills with CPI inflation, month-end data, monthly {start} "
        "to {end}. Development snapshot: the equity series (Kenneth R. French Data Library, from CRSP) is "
        "not cleared for commercial redistribution."
    ),
    series=_series_monthend,
    assets=[
        AssetMeta(
            "us_equity",
            "US equities (total US stock market, month-end total return)",
            SOURCES["french_factors"]["info"],
            EQUITY_FRENCH_TRANSFORM,
            "development-only",
            [
                "This is the whole US stock market (CRSP value-weighted), not the S&P 500. The two are close "
                "but not identical.",
                CPI_GAP_NOTE,
            ],
        ),
        AssetMeta(
            "us_treasury_10y",
            "US 10-year Treasury (total return, derived from month-end yields)",
            SOURCES["DGS10"]["info"],
            BOND_MONTHEND_TRANSFORM,
            "cleared",
            [
                "Derived from yields with a bond-pricing formula, not from prices of traded bonds. Month-end "
                "10-year yields start in 1962, so this snapshot starts in 1962.",
            ],
        ),
        AssetMeta(
            "us_tbill_3m",
            "US cash (3-month T-bills, month-end rate)",
            SOURCES["DTB3"]["info"],
            TBILL_MONTHEND_TRANSFORM,
            "cleared",
            ["Return from the T-bill rate known at the start of each month; the bill's own price changes are not modelled."],
        ),
    ],
    inflation_source=SOURCES["CPIAUCSL"]["info"],
    spot_checks=MONTHEND_SPOT_CHECKS,
    stat_bounds={
        "us_equity": {"geo_annual": (0.07, 0.13), "vol_annual": (0.13, 0.19)},
        "us_treasury_10y": {"geo_annual": (0.04, 0.08), "vol_annual": (0.05, 0.11)},
        "us_tbill_3m": {"geo_annual": (0.03, 0.06), "vol_annual": (0.0, 0.015)},
        "inflation": {"geo_annual": (0.03, 0.045), "vol_annual": (0.0, 0.02)},
    },
    end=CPI_GAP_END,
    sources_used=["french_factors", "DGS10", "DTB3", "CPIAUCSL"],
)

# ---------- recipe: long history (1926+) ----------

def _series_long(read: Read, month: str) -> Dict[str, Series]:
    mkt, rf = _french(read)
    shiller_bonds = t.bond_total_returns(t.parse_datahub_long_rate(read("sp500")))
    return {
        "us_equity": mkt,
        "us_treasury_10y": t.splice(shiller_bonds, _dgs10_returns(read, month), DGS10_START_SWITCH),
        "us_tbill_3m": rf,
        "inflation": t.inflation_rates(t.parse_fred_csv(read("CPIAUCNS"))),
    }


LONG_BOND_TRANSFORM = (
    "Spliced series. From 1962-02: " + BOND_MONTHEND_TRANSFORM + " Before 1962-02 the same par-bond formula "
    "is applied to Robert Shiller's long-term government bond yield ('Long Interest Rate' in the DataHub "
    "file): monthly average GS10 from 1953 and, before 1953, annual long-term government bond yields "
    "interpolated to months. The pre-1962 part is a proxy: interpolated yields hide most monthly moves, "
    "so its volatility is strongly understated."
)
LONG_RF_TRANSFORM = (
    "Monthly nominal return of 1-month T-bills, the RF column of the Fama/French factors file (Ibbotson "
    "Associates until 2024-05, ICE BofA US 1-Month Treasury Bill Index after), in percent / 100. "
    "Approximation: no fees or taxes. The asset id us_tbill_3m is kept for compatibility although the "
    "bills are 1-month bills."
)

LONG = Recipe(
    name="long",
    lineage="long-history",
    description=(
        "Long history for historical replay: US stock market, 10-year Treasuries (proxy before 1962) and "
        "T-bills with CPI inflation, monthly {start} to {end}. Includes the 1929-1932 crash and 1940s "
        "inflation. Development snapshot: equity, bond proxy and cash are not cleared for commercial "
        "redistribution; bond risk before 1962 is understated."
    ),
    series=_series_long,
    assets=[
        AssetMeta(
            "us_equity",
            "US equities (total US stock market, month-end total return, since 1926)",
            SOURCES["french_factors"]["info"],
            EQUITY_FRENCH_TRANSFORM,
            "development-only",
            [
                "This is the whole US stock market (CRSP value-weighted), not the S&P 500. The two are close "
                "but not identical.",
                CPI_GAP_NOTE,
            ],
        ),
        AssetMeta(
            "us_treasury_10y",
            "US 10-year Treasury (total return from yields; proxy before 1962)",
            SHILLER_LONG_RATE_INFO,
            LONG_BOND_TRANSFORM,
            "development-only",
            [
                "Before 1962 bond returns come from yearly long-term bond yields spread over the months, so "
                "month-to-month bond risk before 1962 is strongly understated. Use this series for long-run "
                "replay, not to estimate bond volatility.",
            ],
        ),
        AssetMeta(
            "us_tbill_3m",
            "US cash (1-month T-bill returns, since 1926)",
            dict(SOURCES["french_factors"]["info"], name="Fama/French factors file, RF column (1-month T-bill return)"),
            LONG_RF_TRANSFORM,
            "development-only",
            ["1-month T-bill returns (Ibbotson Associates, then ICE BofA index), not 3-month bills."],
        ),
    ],
    inflation_source=SOURCES["CPIAUCNS"]["info"],
    spot_checks=MONTHEND_SPOT_CHECKS[:-1] + [
        SpotCheck("inflation", "2008-11", -0.03, -0.005, "Nov 2008 CPI drop (not seasonally adjusted)"),
        SpotCheck("us_equity", "1931", -0.50, -0.38, "1931 calendar year (US stocks about -44%)"),
        SpotCheck("us_equity", "1929-10", -0.25, -0.15, "Oct 1929 crash (about -20%)"),
        SpotCheck("us_equity", "1933", 0.40, 0.65, "1933 rebound (about +57%)"),
        SpotCheck("inflation", "1946", 0.12, 0.22, "1946 post-war inflation (about 18% Dec/Dec)"),
        SpotCheck("inflation", "1932", -0.13, -0.07, "1932 deflation (about -10% Dec/Dec)"),
    ],
    stat_bounds={
        "us_equity": {"geo_annual": (0.08, 0.12), "vol_annual": (0.16, 0.22)},
        "us_treasury_10y": {"geo_annual": (0.03, 0.07), "vol_annual": (0.03, 0.11)},
        "us_tbill_3m": {"geo_annual": (0.02, 0.05), "vol_annual": (0.0, 0.015)},
        "inflation": {"geo_annual": (0.02, 0.04), "vol_annual": (0.0, 0.03)},
    },
    end=CPI_GAP_END,
    sources_used=["french_factors", "sp500", "DGS10", "CPIAUCNS"],
)

RECIPES = {r.name: r for r in (SHILLER_AVERAGE, MONTHEND, LONG)}

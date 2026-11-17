"""Pure transforms from raw source files to monthly decimal returns.

All series are dicts keyed by month "YYYY-MM". A value of None means the
source has the month but no observation. Every formula here is an
approximation of a true total return; the approximations are spelled out in
the docstrings and copied into each snapshot asset's `transform` text.
"""

from __future__ import annotations

import csv
import io
import math
from typing import Dict, List, Optional, Tuple

Series = Dict[str, Optional[float]]


# ---------- month helpers ----------

def _month_key(date_text: str) -> str:
    """'1953-04-01' or '1953-04' -> '1953-04'."""
    s = date_text.strip()
    if len(s) < 7 or s[4] != "-":
        raise ValueError(f"unrecognised date {s!r}")
    y, m = int(s[0:4]), int(s[5:7])
    if not 1 <= m <= 12:
        raise ValueError(f"bad month in date {s!r}")
    return f"{y:04d}-{m:02d}"


def prev_month(month: str) -> str:
    y, m = int(month[:4]), int(month[5:7])
    return f"{y - 1:04d}-12" if m == 1 else f"{y:04d}-{m - 1:02d}"


def next_month(month: str) -> str:
    y, m = int(month[:4]), int(month[5:7])
    return f"{y + 1:04d}-01" if m == 12 else f"{y:04d}-{m + 1:02d}"


def month_range(start: str, end: str) -> List[str]:
    out = [start]
    while out[-1] < end:
        out.append(next_month(out[-1]))
    return out


def _num(text: str) -> Optional[float]:
    s = text.strip()
    if s in ("", "."):
        return None
    return float(s)


# ---------- parsing ----------

def parse_fred_csv(text: str) -> Series:
    """FRED fredgraph.csv: header 'observation_date,<ID>', missing values '' or '.'."""
    rows = list(csv.reader(io.StringIO(text)))
    if not rows or len(rows[0]) != 2:
        raise ValueError("expected a two-column FRED CSV")
    out: Series = {}
    for row in rows[1:]:
        if not row:
            continue
        key = _month_key(row[0])
        if key in out:
            raise ValueError(f"duplicate month {key}")
        out[key] = _num(row[1])
    return out


def parse_datahub_sp500(text: str) -> Tuple[Series, Series]:
    """DataHub `s-and-p-500` data.csv -> (price, annualised dividend).

    Dividend 0.0 marks the FRED price-only extension rows after the end of
    Shiller's data, so it is treated as missing.
    """
    reader = csv.DictReader(io.StringIO(text))
    prices: Series = {}
    dividends: Series = {}
    for row in reader:
        key = _month_key(row["Date"])
        if key in prices:
            raise ValueError(f"duplicate month {key}")
        prices[key] = _num(row["SP500"])
        d = _num(row["Dividend"])
        dividends[key] = None if d is None or d == 0.0 else d
    return prices, dividends


# ---------- equity ----------

def equity_total_returns(prices: Series, dividends: Series) -> Dict[str, float]:
    """r_t = (P_t + D_t / 12) / P_{t-1} - 1.

    P is Shiller's monthly average of daily closes (not month-end), D the
    annualised dividend per share. Averaging smooths and lags sharp moves,
    and dividends are added as 1/12 of the annual rate each month instead of
    on their ex-dates.
    """
    out: Dict[str, float] = {}
    for month, p in prices.items():
        p0 = prices.get(prev_month(month))
        d = dividends.get(month)
        if p is None or p0 is None or d is None:
            continue
        out[month] = (p + d / 12.0) / p0 - 1.0
    return out


# ---------- bonds ----------

def bond_price(coupon: float, yld: float, years: float, freq: int = 2) -> float:
    """Price per 1 face of a bond paying `coupon` (decimal, annual) `freq` times
    a year, priced at yield `yld` with `years` to maturity (fractional periods
    allowed: standard annuity formula)."""
    n = years * freq
    if yld == 0:
        return 1.0 + coupon / freq * n
    v = (1.0 + yld / freq) ** (-n)
    return coupon / yld * (1.0 - v) + v


def bond_total_return(y_prev_pct: float, y_now_pct: float, maturity: float = 10.0) -> float:
    """One-month total return of a constant-maturity par bond from yields.

    Buy at the start of the month a par bond with coupon y_{t-1} and
    `maturity` years; a month later it has maturity - 1/12 years left and is
    repriced at y_t. Return = price change + one month of coupon:
        r_t = P(c=y_{t-1}, y=y_t, n=maturity-1/12) - 1 + y_{t-1}/12
    """
    c = y_prev_pct / 100.0
    y = y_now_pct / 100.0
    return bond_price(c, y, maturity - 1.0 / 12.0) - 1.0 + c / 12.0


def bond_total_returns(yields_pct: Series, maturity: float = 10.0) -> Dict[str, float]:
    out: Dict[str, float] = {}
    for month, y in yields_pct.items():
        y0 = yields_pct.get(prev_month(month))
        if y is None or y0 is None:
            continue
        out[month] = bond_total_return(y0, y, maturity)
    return out


# ---------- cash ----------

def tbill_returns(yields_pct: Series) -> Dict[str, float]:
    """r_t = TB3MS_{t-1} / 100 / 12 (rate known at the start of the month)."""
    out: Dict[str, float] = {}
    for month, y in yields_pct.items():
        y0 = yields_pct.get(prev_month(month))
        if y is None or y0 is None:
            continue
        out[month] = y0 / 100.0 / 12.0
    return out


# ---------- inflation ----------

def inflation_rates(cpi: Series) -> Dict[str, float]:
    """pi_t = CPI_t / CPI_{t-1} - 1."""
    out: Dict[str, float] = {}
    for month, c in cpi.items():
        c0 = cpi.get(prev_month(month))
        if c is None or c0 is None:
            continue
        out[month] = c / c0 - 1.0
    return out


# ---------- alignment ----------

def align(
    series: Dict[str, Dict[str, float]], end: Optional[str] = None
) -> Tuple[List[str], Dict[str, List[float]]]:
    """Restrict all series to their common period [max start, min end].

    `end` (YYYY-MM) cuts the period earlier, e.g. before a known source gap.
    Raises if the periods do not overlap or if any series lacks a month
    inside the common period (no silent gap filling).
    """
    starts = [min(s) for s in series.values() if s]
    ends = [max(s) for s in series.values() if s]
    if len(starts) != len(series):
        raise ValueError("a series is empty")
    start, end = max(starts), min(ends + ([end] if end else []))
    if start > end:
        raise ValueError(f"series do not overlap (common start {start} > end {end})")
    months = month_range(start, end)
    cols: Dict[str, List[float]] = {}
    for name, s in series.items():
        missing = [m for m in months if s.get(m) is None]
        if missing:
            raise ValueError(f"series {name} has gaps inside {start}..{end}: {missing[:5]}")
        cols[name] = [s[m] for m in months]  # type: ignore[misc]
    return months, cols


# ---------- iteration 2: month-end sources ----------

def parse_french_factors(text: str) -> Tuple[Dict[str, float], Dict[str, float]]:
    """Ken French `F-F_Research_Data_Factors.csv` -> (market total return, 1-month T-bill return).

    Reads only the first (monthly) block: rows `YYYYMM, Mkt-RF, SMB, HML, RF` in percent.
    The market total return is Mkt-RF + RF (CRSP value-weighted, month-end to month-end,
    dividends included). The annual block that follows is ignored.
    """
    lines = text.splitlines()
    try:
        h = next(i for i, l in enumerate(lines) if l.replace(" ", "").startswith(",Mkt-RF,"))
    except StopIteration:
        raise ValueError("expected a header ',Mkt-RF,SMB,HML,RF'") from None
    if [c.strip() for c in lines[h].split(",")] != ["", "Mkt-RF", "SMB", "HML", "RF"]:
        raise ValueError(f"unexpected Mkt-RF header: {lines[h]!r}")
    mkt: Dict[str, float] = {}
    rf: Dict[str, float] = {}
    for line in lines[h + 1:]:
        cells = [c.strip() for c in line.split(",")]
        if len(cells) != 5 or len(cells[0]) != 6 or not cells[0].isdigit():
            break  # end of the monthly block
        key = _month_key(f"{cells[0][:4]}-{cells[0][4:]}")
        if key in mkt:
            raise ValueError(f"duplicate month {key}")
        vals = [float(c) for c in cells[1:]]
        if any(v <= -99.0 for v in vals):
            raise ValueError(f"missing-value code at {key}")
        mkt[key] = (vals[0] + vals[3]) / 100.0
        rf[key] = vals[3] / 100.0
    if not mkt:
        raise ValueError("no monthly rows after the Mkt-RF header")
    return mkt, rf


def parse_fred_daily_csv(text: str) -> Dict[str, Optional[float]]:
    """FRED fredgraph.csv of a daily series -> {YYYY-MM-DD: value or None}; days must increase."""
    rows = list(csv.reader(io.StringIO(text)))
    if not rows or len(rows[0]) != 2:
        raise ValueError("expected a two-column FRED CSV")
    out: Dict[str, Optional[float]] = {}
    last = ""
    for row in rows[1:]:
        if not row:
            continue
        day = row[0].strip()
        _month_key(day)
        if len(day) != 10:
            raise ValueError(f"expected a daily date, got {day!r}")
        if day in out:
            raise ValueError(f"duplicate day {day}")
        if day < last:
            raise ValueError(f"unsorted days: {day} after {last}")
        last = day
        out[day] = _num(row[1])
    return out


def month_end(daily: Dict[str, Optional[float]], complete_before: str) -> Series:
    """Last valid daily observation of each month, for months strictly before `complete_before`
    (YYYY-MM; the month of retrieval is incomplete and is dropped)."""
    out: Series = {}
    for day, v in daily.items():  # days are sorted, so later days overwrite earlier ones
        m = day[:7]
        if m >= complete_before or v is None:
            continue
        out[m] = v
    return out


def tbill_returns_discount(month_end_pct: Series, days: int = 91) -> Dict[str, float]:
    """Monthly return of holding 3-month bills bought at the previous month-end.

    The quoted rate d is a bank-discount rate: price = 1 - d * days / 360. The 91-day
    holding return 1/price - 1 is converted to one month (365.25/12 days) by compounding.
    """
    out: Dict[str, float] = {}
    for month, d in month_end_pct.items():
        d0 = month_end_pct.get(prev_month(month))
        if d is None or d0 is None:
            continue
        price = 1.0 - d0 / 100.0 * days / 360.0
        out[month] = (1.0 / price) ** ((365.25 / 12.0) / days) - 1.0
    return out


def parse_datahub_long_rate(text: str) -> Series:
    """'Long Interest Rate' column (percent) of the DataHub Shiller file; 0.0 marks missing rows."""
    out: Series = {}
    for row in csv.DictReader(io.StringIO(text)):
        key = _month_key(row["Date"])
        if key in out:
            raise ValueError(f"duplicate month {key}")
        v = _num(row["Long Interest Rate"])
        out[key] = None if v is None or v == 0.0 else v
    return out


def splice(before: Dict[str, float], after: Dict[str, float], switch: str) -> Dict[str, float]:
    """`before` for months < switch, `after` from switch on (documented series splice)."""
    out = {m: v for m, v in before.items() if m < switch}
    out.update({m: v for m, v in after.items() if m >= switch})
    return dict(sorted(out.items()))


def window_count(months: int, horizon_years: int) -> int:
    """Overlapping monthly-start windows of `horizon_years` that fit in `months` months."""
    return max(0, months - 12 * horizon_years + 1)


# ---------- rounding ----------

def round_sig(x: float, digits: int = 6) -> float:
    if x == 0 or not math.isfinite(x):
        return 0.0 if x == 0 else x
    r = float(f"{x:.{digits}g}")
    return 0.0 if r == 0 else r

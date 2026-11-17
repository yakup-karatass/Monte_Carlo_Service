"""Iteration 2: month-end sources (Ken French factors, FRED daily series) and long-history helpers."""

import math

import pytest

from mcdata import transform as t

FRENCH = (
    "This file was created using the 202609 CRSP database.\n"
    "The 1-month TBill rate data until 202405 are from Ibbotson Associates.\n"
    "\n"
    ",Mkt-RF,SMB,HML,RF\n"
    "192607,   2.89,  -2.42,  -2.75,   0.22\n"
    "192608,   2.64,  -1.44,   4.13,   0.25\n"
    "\n"
    " Annual Factors: January-December \n"
    ",Mkt-RF,SMB,HML,RF\n"
    "  1927,  29.47,  -2.04,  -3.54,   3.12\n"
)


def test_parse_french_factors_reads_monthly_block_only_and_adds_rf():
    mkt, rf = t.parse_french_factors(FRENCH)
    assert list(mkt) == ["1926-07", "1926-08"]
    assert mkt["1926-07"] == pytest.approx((2.89 + 0.22) / 100)
    assert rf["1926-08"] == pytest.approx(0.0025)


def test_parse_french_factors_rejects_unexpected_header():
    with pytest.raises(ValueError, match="Mkt-RF"):
        t.parse_french_factors("x\n,A,B\n192607,1,2\n")


def test_parse_french_factors_rejects_missing_value_codes():
    bad = FRENCH.replace("   2.64", " -99.99")
    with pytest.raises(ValueError, match="missing-value"):
        t.parse_french_factors(bad)


def test_month_end_takes_last_valid_daily_observation():
    text = (
        "observation_date,DGS10\n"
        "1962-01-02,4.06\n1962-01-30,4.10\n1962-01-31,.\n"
        "1962-02-01,4.09\n1962-02-28,4.00\n"
        "1962-03-01,3.99\n"
    )
    daily = t.parse_fred_daily_csv(text)
    out = t.month_end(daily, complete_before="1962-03")
    assert out == {"1962-01": 4.10, "1962-02": 4.00}  # March is incomplete: dropped


def test_month_end_rejects_unsorted_or_duplicate_days():
    with pytest.raises(ValueError, match="duplicate"):
        t.parse_fred_daily_csv("observation_date,X\n2000-01-03,1\n2000-01-03,2\n")


def test_tbill_returns_from_discount_rate_use_investment_yield():
    # 5% discount, 91 days: price 1 - 0.05*91/360; monthly return compounds the 91-day return.
    out = t.tbill_returns_discount({"2000-01": 5.0, "2000-02": 6.0})
    price = 1 - 0.05 * 91 / 360
    expected = (1 / price) ** ((365.25 / 12) / 91) - 1
    assert out == {"2000-02": pytest.approx(expected)}
    assert expected > 0.05 / 12  # investment yield is above the discount rate


def test_parse_datahub_long_rate_treats_zero_as_missing():
    text = (
        "Date,SP500,Dividend,Earnings,Consumer Price Index,Long Interest Rate,Real Price,Real Dividend,Real Earnings,PE10\n"
        "1926-06-01,13.4,0.69,1.2,17.7,3.7,1,1,1,1\n"
        "2023-07-01,4508.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0\n"
    )
    assert t.parse_datahub_long_rate(text) == {"1926-06": 3.7, "2023-07": None}


def test_splice_switches_source_at_month():
    a = {"2000-01": 1.0, "2000-02": 2.0, "2000-03": 3.0}
    b = {"2000-02": 20.0, "2000-03": 30.0, "2000-04": 40.0}
    assert t.splice(a, b, "2000-03") == {"2000-01": 1.0, "2000-02": 2.0, "2000-03": 30.0, "2000-04": 40.0}


def test_align_end_cuts_before_a_known_gap():
    s = {"x": {"2000-01": 1.0, "2000-02": 1.0, "2000-04": 1.0}, "y": {"2000-01": 2.0, "2000-02": 2.0, "2000-04": 2.0}}
    with pytest.raises(ValueError, match="gaps"):
        t.align(s)
    months, cols = t.align(s, end="2000-02")
    assert months == ["2000-01", "2000-02"] and cols["y"] == [2.0, 2.0]


def test_overlapping_window_counts():
    assert t.window_count(764, 10) == 645
    assert t.window_count(100, 10) == 0
    assert math.isclose(t.window_count(120, 10), 1)

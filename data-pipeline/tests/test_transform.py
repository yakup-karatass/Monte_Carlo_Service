import math

import pytest

from mcdata import transform as t


# ---------- parsing ----------

def test_parse_fred_csv_reads_months_and_missing_values():
    text = "observation_date,GS10\n1953-04-01,2.83\n1953-05-01,\n1953-06-01,.\n1953-07-01,3.1\n"
    out = t.parse_fred_csv(text)
    assert out == {"1953-04": 2.83, "1953-05": None, "1953-06": None, "1953-07": 3.1}


def test_parse_fred_csv_rejects_duplicate_month():
    text = "observation_date,X\n2000-01-01,1\n2000-01-01,2\n"
    with pytest.raises(ValueError, match="duplicate"):
        t.parse_fred_csv(text)


def test_parse_datahub_sp500_treats_zero_dividend_as_missing():
    text = (
        "Date,SP500,Dividend,Earnings,Consumer Price Index,Long Interest Rate,Real Price,Real Dividend,Real Earnings,PE10\n"
        "2023-06-01,4345.37,68.71,181.17,305.11,3.75,4359.88,68.94,181.77,29.94\n"
        "2023-07-01,4508.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0\n"
    )
    prices, dividends = t.parse_datahub_sp500(text)
    assert prices == {"2023-06": 4345.37, "2023-07": 4508.0}
    assert dividends == {"2023-06": 68.71, "2023-07": None}


# ---------- month arithmetic ----------

def test_prev_month_crosses_year_boundary():
    assert t.prev_month("2000-01") == "1999-12"
    assert t.prev_month("2000-07") == "2000-06"


def test_month_range_inclusive():
    assert t.month_range("1999-11", "2000-02") == ["1999-11", "1999-12", "2000-01", "2000-02"]


# ---------- equity ----------

def test_equity_total_return_adds_one_twelfth_of_annual_dividend():
    prices = {"2000-01": 100.0, "2000-02": 102.0}
    dividends = {"2000-01": 2.0, "2000-02": 2.4}
    r = t.equity_total_returns(prices, dividends)
    assert r == {"2000-02": pytest.approx((102.0 + 2.4 / 12) / 100.0 - 1)}


def test_equity_total_return_skips_months_without_dividend():
    prices = {"2000-01": 100.0, "2000-02": 102.0, "2000-03": 103.0}
    dividends = {"2000-01": 2.0, "2000-02": 2.4, "2000-03": None}
    assert set(t.equity_total_returns(prices, dividends)) == {"2000-02"}


# ---------- bonds ----------

def test_bond_return_unchanged_yield_earns_the_coupon():
    # A par bond repriced at its own coupon yield stays at par: return = coupon / 12.
    assert t.bond_total_return(5.0, 5.0) == pytest.approx(0.05 / 12, abs=1e-12)


def test_bond_price_matches_discounted_cash_flows_for_whole_periods():
    # 10-year bond, 6% coupon (semiannual), priced at 7%: compare with explicit PV.
    c, y, n = 0.06, 0.07, 20
    pv = sum((c / 2) / (1 + y / 2) ** k for k in range(1, n + 1)) + 1 / (1 + y / 2) ** n
    assert t.bond_price(c, y, 10.0) == pytest.approx(pv, rel=1e-12)


def test_bond_return_falls_when_yield_rises_by_about_duration():
    r = t.bond_total_return(5.0, 6.0)
    # Modified duration of a 10y 5% par bond is about 7.8; 1pp rise => roughly -7%.
    assert -0.08 < r < -0.06


def test_bond_total_returns_uses_previous_month_yield():
    y = {"2000-01": 5.0, "2000-02": 5.0, "2000-03": None, "2000-04": 5.0}
    out = t.bond_total_returns(y)
    assert out == {"2000-02": pytest.approx(0.05 / 12)}


# ---------- cash ----------

def test_tbill_return_is_previous_month_yield_over_twelve():
    out = t.tbill_returns({"2000-01": 6.0, "2000-02": 3.0})
    assert out == {"2000-02": pytest.approx(0.005)}


# ---------- inflation ----------

def test_inflation_is_cpi_ratio_minus_one():
    out = t.inflation_rates({"2000-01": 100.0, "2000-02": 100.5, "2000-03": None})
    assert out == {"2000-02": pytest.approx(0.005)}


# ---------- alignment ----------

def test_align_uses_common_period():
    a = {"2000-01": 0.1, "2000-02": 0.2, "2000-03": 0.3}
    b = {"2000-02": 1.0, "2000-03": 2.0, "2000-04": 3.0}
    months, cols = t.align({"a": a, "b": b})
    assert months == ["2000-02", "2000-03"]
    assert cols == {"a": [0.2, 0.3], "b": [1.0, 2.0]}


def test_align_raises_on_gap_inside_common_period():
    a = {"2000-01": 0.1, "2000-03": 0.3}
    b = {"2000-01": 1.0, "2000-02": 2.0, "2000-03": 3.0}
    with pytest.raises(ValueError, match="a.*2000-02"):
        t.align({"a": a, "b": b})


def test_align_raises_when_no_overlap():
    with pytest.raises(ValueError, match="overlap"):
        t.align({"a": {"2000-01": 1.0}, "b": {"2001-01": 1.0}})


# ---------- rounding ----------

@pytest.mark.parametrize(
    "x,expected",
    [(0.0123456789, 0.0123457), (-0.000123456789, -0.000123457), (0.0, 0.0), (1.0, 1.0)],
)
def test_round_sig_keeps_six_significant_digits(x, expected):
    assert t.round_sig(x) == expected


def test_round_sig_never_returns_negative_zero():
    assert math.copysign(1.0, t.round_sig(-0.0)) == 1.0

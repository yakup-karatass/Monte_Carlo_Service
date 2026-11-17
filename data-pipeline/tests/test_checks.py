from mcdata import checks


def _snap(months, returns, inflation=None):
    s = {
        "snapshotId": "x",
        "createdAt": "2026-01-01T00:00:00Z",
        "frequency": "monthly",
        "period": {"start": months[0], "end": months[-1]},
        "months": months,
        "assets": [{"id": "a", "label": "A", "source": {}, "transform": "t", "returns": returns}],
        "checksumSha256": "0" * 64,
    }
    if inflation is not None:
        s["inflation"] = {"source": {}, "values": inflation}
    return s


def test_clean_snapshot_passes():
    assert checks.structural_checks(_snap(["2000-01", "2000-02"], [0.01, -0.02], [0.001, 0.002])) == []


def test_gap_in_months_is_reported():
    errs = checks.structural_checks(_snap(["2000-01", "2000-03"], [0.01, 0.02]))
    assert any("gap" in e for e in errs)


def test_duplicate_month_is_reported():
    errs = checks.structural_checks(_snap(["2000-01", "2000-01"], [0.01, 0.02]))
    assert any("duplicate" in e for e in errs)


def test_length_mismatch_is_reported():
    errs = checks.structural_checks(_snap(["2000-01", "2000-02"], [0.01]))
    assert any("length" in e for e in errs)


def test_out_of_range_return_is_reported():
    errs = checks.structural_checks(_snap(["2000-01", "2000-02"], [0.01, 0.75]))
    assert any("range" in e and "2000-02" in e for e in errs)


def test_non_finite_value_is_reported():
    errs = checks.structural_checks(_snap(["2000-01", "2000-02"], [0.01, float("nan")]))
    assert any("finite" in e for e in errs)


def test_implausible_inflation_is_reported():
    errs = checks.structural_checks(_snap(["2000-01", "2000-02"], [0.01, 0.0], [0.001, 0.2]))
    assert any("inflation" in e for e in errs)


def test_valid_license_status_and_caveats_pass():
    s = _snap(["2000-01", "2000-02"], [0.01, 0.0])
    s["assets"][0].update(licenseStatus="development-only", caveats=["Smoothed series."])
    assert checks.structural_checks(s) == []


def test_unknown_license_status_is_reported():
    s = _snap(["2000-01", "2000-02"], [0.01, 0.0])
    s["assets"][0]["licenseStatus"] = "maybe"
    assert any("licenseStatus" in e for e in checks.structural_checks(s))


def test_malformed_caveats_are_reported():
    s = _snap(["2000-01", "2000-02"], [0.01, 0.0])
    s["assets"][0]["caveats"] = "not a list"
    assert any("caveats" in e for e in checks.structural_checks(s))
    s["assets"][0]["caveats"] = ["ok", ""]
    assert any("caveats" in e for e in checks.structural_checks(s))


def test_bundled_assets_declare_license_status_and_caveats():
    from mcdata.sources import ASSETS, CAVEATS, LICENSE_STATUS

    for aid, _ in ASSETS:
        assert LICENSE_STATUS[aid] in checks.LICENSE_STATUSES
        assert CAVEATS[aid] and all(c.strip() for c in CAVEATS[aid])
    assert LICENSE_STATUS["us_equity"] == "development-only"


def test_period_must_match_months():
    s = _snap(["2000-01", "2000-02"], [0.01, 0.0])
    s["period"]["end"] = "2000-03"
    assert any("period" in e for e in checks.structural_checks(s))


def test_spot_check_fails_when_month_is_not_a_drawdown():
    s = _snap(["1987-09", "1987-10"], [0.0, 0.05])
    rules = [checks.SpotCheck("a", "1987-10", None, -0.10, "Oct 1987 crash")]
    errs = checks.spot_checks(s, rules)
    assert len(errs) == 1 and "Oct 1987" in errs[0]


def test_spot_check_passes_inside_bounds():
    s = _snap(["1987-09", "1987-10"], [0.0, -0.15])
    rules = [checks.SpotCheck("a", "1987-10", None, -0.10, "Oct 1987 crash")]
    assert checks.spot_checks(s, rules) == []


def test_spot_check_reports_missing_month():
    s = _snap(["1990-01", "1990-02"], [0.0, 0.0])
    rules = [checks.SpotCheck("a", "1987-10", None, -0.10, "Oct 1987 crash")]
    assert "not in snapshot" in checks.spot_checks(s, rules)[0]


def test_annual_return_compounds_calendar_year():
    months = [f"2000-{m:02d}" for m in range(1, 13)]
    s = _snap(months, [0.01] * 12)
    assert abs(checks.calendar_year_return(s, "a", 2000) - (1.01 ** 12 - 1)) < 1e-12


def test_summary_stats_annualise_mean_and_volatility():
    months = [f"2000-{m:02d}" for m in range(1, 13)] + [f"2001-{m:02d}" for m in range(1, 13)]
    s = _snap(months, [0.01, -0.01] * 12)
    st = checks.summary_stats(s)["a"]
    assert abs(st["arith_annual"] - 0.0) < 1e-12
    assert abs(st["vol_annual"] - 0.01 * (24 / 23) ** 0.5 * 12 ** 0.5) < 1e-9


def test_july_1946_inflation_is_accepted():
    # Real CPI-U NSA value (+5.9%, end of wartime price controls); the long-history snapshot contains it.
    assert checks.structural_checks(_snap(["1946-06", "1946-07"], [0.01, 0.0], [0.009, 0.0588]) ) == []

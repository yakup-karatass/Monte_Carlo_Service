from mcdata import checks
from mcdata.recipes import RECIPES


def test_all_recipes_keep_the_same_asset_ids():
    ids = {name: [a.id for a in r.assets] for name, r in RECIPES.items()}
    assert all(v == ["us_equity", "us_treasury_10y", "us_tbill_3m"] for v in ids.values()), ids


def test_every_asset_records_license_status_source_and_caveats():
    for r in RECIPES.values():
        for a in r.assets:
            assert a.license_status in checks.LICENSE_STATUSES
            assert a.caveats and all(c.strip() for c in a.caveats)
            assert a.source["name"] and a.source["url"] and a.source["license"]
            assert a.transform.strip()


def test_sources_without_an_open_license_are_development_only():
    for r in RECIPES.values():
        for a in r.assets:
            lic = a.source["license"].lower()
            if "no license" in lic or "no stated license" in lic or "development use only" in lic:
                assert a.license_status == "development-only", (r.name, a.id)


def test_monthend_and_long_have_separate_lineages():
    assert RECIPES["monthend"].lineage == RECIPES["shiller-average"].lineage == "default"
    assert RECIPES["long"].lineage == "long-history"

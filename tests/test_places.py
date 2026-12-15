import numpy as np
import pandas as pd

from manchitra.places import GEONAMES_COLUMNS, build_places

EXPECTED_COLUMNS = {
    "place_id",
    "name",
    "lat",
    "lon",
    "state",
    "state_code",
    "district_code",
    "population",
    "feature_code",
    "tier",
    "namesake_count",
    "is_main",
    "cell",
    "pool",
}


def test_reads_the_19_geonames_columns(raw: pd.DataFrame) -> None:
    assert list(raw.columns) == list(GEONAMES_COLUMNS)
    assert len(GEONAMES_COLUMNS) == 19
    assert len(raw) == 11


def test_admin1_keeps_india_only(admin1: dict[str, str]) -> None:
    assert admin1["21"] == "Odisha"
    assert "01" not in admin1


def test_filters_and_namesakes(places: pd.DataFrame) -> None:
    assert set(places.columns) == EXPECTED_COLUMNS
    assert not places.feature_code.isin(["PPLQ", "PPLX", "PPLH", "PPLW"]).any()
    assert "Sector 17" not in set(places.name)
    assert "Khordha" not in set(places.name)
    assert places.name.str.len().min() >= 3
    rampur = places[places.name.str.strip().str.lower() == "rampur"]
    assert len(rampur) == 3 and (rampur.namesake_count == 3).all() and not rampur.is_main.any()
    assert (rampur.pool == "none").all()
    assert places.loc[places.name == "Bhubaneswar", "tier"].item() == "city"


def test_tiers_states_and_cells(places: pd.DataFrame) -> None:
    row = places.set_index("name")
    assert row.loc["Pipili", "tier"] == "town"
    assert row.loc["Ganjamkhol", "tier"] == "village"
    assert row.loc["Bhubaneswar", "state"] == "Odisha"
    assert row.loc["Bhubaneswar", "state_code"] == "21"
    assert row.loc["Bhubaneswar", "cell"] == "40_171"
    main = places[places.is_main]
    assert set(main.name) == {"Bhubaneswar", "Pipili", "Ganjamkhol"}
    assert (main.pool != "none").all()
    assert (main.namesake_count == 1).all()


def test_same_seed_same_table(raw: pd.DataFrame, admin1: dict[str, str]) -> None:
    assert build_places(raw, admin1, seed=0).equals(build_places(raw, admin1, seed=0))


def _synthetic_raw(
    names: list[str], populations: list[int], admin1_code: str = "21"
) -> pd.DataFrame:
    n = len(names)
    rng = np.random.default_rng(1)
    return pd.DataFrame(
        {
            "geonameid": np.arange(1, n + 1),
            "name": names,
            "asciiname": names,
            "alternatenames": [""] * n,
            "latitude": rng.uniform(10, 30, n),
            "longitude": rng.uniform(72, 90, n),
            "feature_class": ["P"] * n,
            "feature_code": ["PPL"] * n,
            "country_code": ["IN"] * n,
            "cc2": [""] * n,
            "admin1_code": [admin1_code] * n,
            "admin2_code": [""] * n,
            "admin3_code": [""] * n,
            "admin4_code": [""] * n,
            "population": populations,
            "elevation": [""] * n,
            "dem": [0] * n,
            "timezone": ["Asia/Kolkata"] * n,
            "modification_date": ["2026-12-01"] * n,
        }
    )


def test_tier_boundaries_and_town_threshold() -> None:
    raw = _synthetic_raw(
        ["Alpha", "Bravo", "Charlie", "Delta", "Echo"], [100_000, 99_999, 5_000, 4_999, 1_500]
    )
    tiers = build_places(raw, {"21": "Odisha"}).set_index("name").tier
    assert tiers.to_dict() == {
        "Alpha": "city",
        "Bravo": "town",
        "Charlie": "town",
        "Delta": "village",
        "Echo": "village",
    }
    lowered = build_places(raw, {"21": "Odisha"}, town_min=1_000).set_index("name").tier
    assert lowered["Echo"] == "town"


def test_villages_are_capped_per_state_but_towns_are_not() -> None:
    names = [f"Village{chr(65 + i)}{chr(65 + i)}" for i in range(10)] + ["Townone", "Towntwo"]
    raw = _synthetic_raw(names, [0] * 10 + [20_000, 30_000])
    places = build_places(raw, {"21": "Odisha"}, village_cap_per_state=3)
    used = places[places.pool != "none"]
    assert (used.tier == "village").sum() == 3
    assert {"Townone", "Towntwo"} <= set(used.name)
    assert (used.is_main).all()
    assert not places[(places.tier == "village") & (places.pool == "none")].is_main.any()


def test_pools_split_the_main_set() -> None:
    names = [f"Place{chr(65 + i // 26)}{chr(65 + i % 26)}" for i in range(40)]
    raw = _synthetic_raw(names, [20_000] * 40)
    places = build_places(raw, {"21": "Odisha"}, dev_size=10)
    assert (places.pool == "dev").sum() == 10
    assert (places.pool == "eval").sum() == 30
    capped = build_places(raw, {"21": "Odisha"}, dev_size=5000)
    assert (capped.pool == "dev").sum() == 20
    assert (capped.pool == "eval").sum() == 20


def test_name_filters_and_namesake_spelling() -> None:
    raw = _synthetic_raw(
        ["Rampur (East)", "A-B", "Navi  Mumbai", "navi mumbai", "Kolkata"], [0, 0, 0, 0, 0]
    )
    places = build_places(raw, {"21": "Odisha"})
    assert set(places.name) == {"Navi Mumbai", "navi mumbai", "Kolkata"}
    assert "Rampur (East)" not in set(places.name)
    assert "A-B" not in set(places.name)
    navi = places[places.name.str.lower().str.split().str.join(" ") == "navi mumbai"]
    assert len(navi) == 2 and (navi.namesake_count == 2).all()


def test_unknown_state_code_is_kept_as_unknown() -> None:
    raw = _synthetic_raw(["Somewhere"], [0], admin1_code="00")
    places = build_places(raw, {"21": "Odisha"})
    assert places.state.item() == "Unknown"


def test_the_four_metros_are_in_the_main_place_table() -> None:
    from pathlib import Path

    from manchitra.cli import METROS

    table = pd.read_parquet(Path(__file__).resolve().parents[1] / "results" / "places_main.parquet")
    assert set(METROS) <= set(table["name"])

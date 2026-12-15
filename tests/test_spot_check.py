import numpy as np
import pandas as pd
import pytest

from manchitra.cli import main
from manchitra.places import SPOT_CHECK_COLUMNS, spot_check


def _places(n: int = 60, n_main: int = 45) -> pd.DataFrame:
    rng = np.random.default_rng(1)
    return pd.DataFrame(
        {
            "place_id": np.arange(1000, 1000 + n),
            "name": [f"Place{i}" for i in range(n)],
            "lat": rng.uniform(8, 35, n).round(5),
            "lon": rng.uniform(69, 96, n).round(5),
            "state": rng.choice(["Odisha", "Kerala", "Punjab"], n),
            "tier": rng.choice(["city", "town", "village"], n),
            "is_main": [True] * n_main + [False] * (n - n_main),
        }
    )


def test_spot_check_draws_main_set_places_only() -> None:
    places = _places()
    out = spot_check(places, n=20)
    assert list(out.columns) == list(SPOT_CHECK_COLUMNS)
    assert len(out) == 20
    assert out["place_id"].is_unique
    main_ids = set(places.loc[places["is_main"], "place_id"])
    assert set(out["place_id"]) <= main_ids


def test_spot_check_same_seed_same_rows() -> None:
    places = _places()
    first = spot_check(places, n=20, seed=0)
    assert first.equals(spot_check(places, n=20, seed=0))
    assert set(first["place_id"]) != set(spot_check(places, n=20, seed=1)["place_id"])


def test_spot_check_links_and_blank_marks() -> None:
    places = _places()
    out = spot_check(places, n=5)
    row = out.iloc[0]
    src = places.set_index("place_id").loc[row["place_id"]]
    assert row["geonames_url"] == f"https://www.geonames.org/{row['place_id']}"
    assert f"mlat={src['lat']:.5f}&mlon={src['lon']:.5f}" in row["osm_url"]
    assert (out["wrong"] == "").all() and (out["note"] == "").all()


def test_spot_check_refuses_more_rows_than_the_main_set() -> None:
    with pytest.raises(ValueError, match="45 main-set places"):
        spot_check(_places(), n=46)


def test_spotcheck_command_writes_the_csv(tmp_path) -> None:  # type: ignore[no-untyped-def]
    src = tmp_path / "places.parquet"
    _places().to_parquet(src)
    out = tmp_path / "spot_check.csv"
    assert main(["spotcheck", "--places", str(src), "--out", str(out), "--n", "7"]) == 0
    table = pd.read_csv(out, keep_default_na=False)
    assert list(table.columns) == list(SPOT_CHECK_COLUMNS)
    assert len(table) == 7

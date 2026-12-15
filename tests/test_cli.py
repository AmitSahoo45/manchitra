from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from manchitra.cli import main

FIXTURES = Path(__file__).parent / "fixtures"


def test_places_command_writes_the_table(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    out = tmp_path / "places.parquet"
    main_out = tmp_path / "places_main.parquet"
    code = main(
        [
            "places",
            "--geonames",
            str(FIXTURES / "geonames_sample.tsv"),
            "--admin1",
            str(FIXTURES / "admin1_sample.txt"),
            "--out",
            str(out),
            "--main-out",
            str(main_out),
        ]
    )
    assert code == 0
    table = pd.read_parquet(out)
    assert len(table) == 6
    main_set = pd.read_parquet(main_out)
    assert set(main_set.name) == {"Bhubaneswar", "Pipili", "Ganjamkhol"}
    assert list(main_set.columns) == list(table.columns)
    printed = capsys.readouterr().out
    assert "tier" in printed and "pool" in printed
    assert "rampur" in printed.lower()


def _synthetic_places(rng: "np.random.Generator", n: int = 200) -> pd.DataFrame:
    from helpers import suffix_names_and_positions

    from manchitra.geo import cell_id, from_local_km

    names, y = suffix_names_and_positions(rng)
    names, y = names[:n], y[:n]
    lat, lon = from_local_km(y[:, 0], y[:, 1])
    return pd.DataFrame(
        {
            "place_id": np.arange(n) + 1000,
            "name": names,
            "lat": lat,
            "lon": lon,
            "state": np.where(np.arange(n) < n // 2, "North", "South"),
            "state_code": "00",
            "district_code": "",
            "population": 0,
            "feature_code": "PPL",
            "tier": np.where(np.arange(n) % 3 == 0, "town", "village"),
            "namesake_count": 1,
            "is_main": True,
            "cell": [cell_id(a, b, 0.1) for a, b in zip(lat, lon, strict=True)],
            "pool": np.where(np.arange(n) % 4 == 0, "dev", "eval"),
        }
    )


def test_floor_command_writes_oof_tables(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], rng: "np.random.Generator"
) -> None:
    places = _synthetic_places(rng, n=600)
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    out_dir = tmp_path / "oof"
    report = tmp_path / "floor.md"
    code = main(
        [
            "floor",
            "--places",
            str(places_path),
            "--split",
            "block",
            "--out",
            str(out_dir),
            "--report",
            str(report),
        ]
    )
    assert code == 0
    n_eval = int((places.pool == "eval").sum())
    for decoder in ("ridge", "gbt"):
        oof = pd.read_parquet(out_dir / f"spelling-{decoder}__none__block.parquet")
        assert list(oof.columns) == ["place_id", "layer", "fold", "pred_lat", "pred_lon", "err_km"]
        assert len(oof) == n_eval and (oof.layer == -1).all()
        assert set(oof.place_id) == set(places.loc[places.pool == "eval", "place_id"])
    printed = capsys.readouterr().out
    assert "centre of India" in printed and "centre of state" in printed
    assert "floor" in report.read_text()


def test_floor_command_state_split_holds_out_whole_states(
    tmp_path: Path, rng: "np.random.Generator"
) -> None:
    places = _synthetic_places(rng, n=600)
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    out_dir = tmp_path / "oof"
    report = tmp_path / "floor.md"
    args = ["floor", "--places", str(places_path), "--split", "state", "--out", str(out_dir)]
    assert main([*args, "--report", str(report)]) == 0
    oof = pd.read_parquet(out_dir / "spelling-ridge__none__state.parquet")
    oof = oof.merge(places, on="place_id")
    assert (oof.groupby("state")["fold"].nunique() == 1).all()
    assert oof["fold"].nunique() == places["state"].nunique()

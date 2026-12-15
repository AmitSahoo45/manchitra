"""Task 11: the site bundle."""

import dataclasses
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from test_analysis import models, places, tiny_oof_dir  # noqa: F401  (fixtures)

from manchitra.analysis import by_state, by_tier, layer_curves, scorecard
from manchitra.cli import main
from manchitra.config import ModelSpec
from manchitra.export import build_site_bundle, stage_dataset
from manchitra.floor import centre_guess_oof
from manchitra.geo import to_local_km
from manchitra.metrics import errors_km

Tables = tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]


@pytest.fixture
def tables(
    tiny_oof_dir: Path,  # noqa: F811
    places: pd.DataFrame,  # noqa: F811
    models: dict[str, ModelSpec],  # noqa: F811
) -> Tables:
    return (
        scorecard(tiny_oof_dir, places, models),
        by_state(tiny_oof_dir, places, models),
        layer_curves(tiny_oof_dir, places, models),
    )


@pytest.fixture
def bundle(
    tmp_path: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
    tables: Tables,
    models: dict[str, ModelSpec],  # noqa: F811
) -> Path:
    out = tmp_path / "bundle"
    build_site_bundle(places, tiny_oof_dir, *tables, models=models, out_dir=out)
    return out


def _bin(path: Path) -> np.ndarray:
    return np.fromfile(path, dtype="<f4").reshape(-1, 2)


def _row_of_each_pool(cols: dict[str, list], places: pd.DataFrame) -> dict[str, int]:  # noqa: F811
    pool = places.set_index("place_id")["pool"]
    return {
        p: next(i for i, pid in enumerate(cols["id"]) if pool[pid] == p) for p in ("dev", "eval")
    }


def test_bundle_rows_match_the_tables(
    tmp_path: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
    tables: Tables,
    models: dict[str, ModelSpec],  # noqa: F811
) -> None:
    out = tmp_path / "bundle"
    idx = build_site_bundle(places, tiny_oof_dir, *tables, models=models, out_dir=out)
    cols = json.loads((out / "places.json").read_text())
    pred = _bin(out / "pred" / "fake.bin")
    assert len(cols["id"]) == len(pred) == idx["n_places"] == len(places)
    assert idx["models"] == ["fake"]
    assert np.isfinite(pred).all()
    best = int(tables[0].iloc[0]["layer"])
    for pool, row in _row_of_each_pool(cols, places).items():
        oof = pd.read_parquet(tiny_oof_dir / f"fake__P1__block__{pool}.parquet")
        want = oof[oof["layer"] == best].set_index("place_id").loc[cols["id"][row]]
        assert pred[row] == pytest.approx(want[["pred_lat", "pred_lon"]].to_numpy(float), abs=1e-4)


def test_places_are_sorted_by_name_with_true_positions(
    bundle: Path,
    places: pd.DataFrame,  # noqa: F811
) -> None:
    cols = json.loads((bundle / "places.json").read_text())
    assert set(cols) == {"id", "name", "state", "tier", "lat", "lon"}
    assert cols["name"] == sorted(cols["name"], key=str.lower)
    truth = places.set_index("place_id")
    i = len(cols["id"]) // 2
    assert cols["lat"][i] == pytest.approx(truth.loc[cols["id"][i], "lat"], abs=1e-4)
    assert cols["state"][i] == truth.loc[cols["id"][i], "state"]


def test_spelling_dots_come_from_the_better_floor(
    bundle: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
) -> None:
    def floor(pool: str, decoder: str) -> pd.DataFrame:
        return pd.read_parquet(tiny_oof_dir / f"fake__P1__block__{pool}__floor-{decoder}.parquet")

    better = min(
        ("ridge", "gbt", "knn"), key=lambda d: float(np.median(floor("eval", d)["err_km"]))
    )
    cols = json.loads((bundle / "places.json").read_text())
    spelling = _bin(bundle / "pred" / "spelling.bin")
    for pool, row in _row_of_each_pool(cols, places).items():
        want = floor(pool, better).set_index("place_id").loc[cols["id"][row]]
        assert spelling[row] == pytest.approx(
            want[["pred_lat", "pred_lon"]].to_numpy(float), abs=1e-4
        )


def test_models_carry_the_scorecard_and_three_reference_numbers(
    bundle: Path,
    places: pd.DataFrame,  # noqa: F811
    tables: Tables,
    tiny_oof_dir: Path,  # noqa: F811
) -> None:
    (entry,) = json.loads((bundle / "models.json").read_text())
    card = tables[0].iloc[0]
    assert entry["key"] == "fake" and entry["label"] == "fake"
    assert entry["best_layer"] == card["layer"]
    keys = ("median_km", "ci_lo", "ci_hi", "floor_median_km", "gain_km", "params_b")
    for k in (*keys, "gain_ci_lo", "gain_ci_hi"):  # the gain is shown with its interval
        assert entry[k] == pytest.approx(card[k], abs=0.05), k
    curve = tables[2].sort_values("layer")["median_km"].to_numpy()
    assert entry["layers"] == pytest.approx(curve, abs=0.05)
    # the layer curve is on dev, so its spelling-only line is the dev floor (rule R3)
    assert entry["layers_floor_km"] == pytest.approx(tables[2]["floor_median_km"].iloc[0])
    ev = places[places["pool"] == "eval"].set_index("place_id")
    fold = pd.read_parquet(tiny_oof_dir / "fake__P1__block__eval__floor-ridge.parquet")
    rows = ev.loc[fold["place_id"]]
    y = np.column_stack(to_local_km(rows["lat"].to_numpy(float), rows["lon"].to_numpy(float)))
    centre = float(np.median(errors_km(centre_guess_oof(y, fold["fold"].to_numpy()), y)))
    assert entry["centre_median_km"] == pytest.approx(centre, abs=0.05)
    assert entry["centre_median_km"] > entry["state_centre_median_km"] > 0


def test_models_carry_their_tier_gains_with_intervals(
    tmp_path: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
    tables: Tables,
    models: dict[str, ModelSpec],  # noqa: F811
) -> None:
    # The site shows cities, towns and villages beside spelling only, each gain with its interval.
    tiers = by_tier(tiny_oof_dir, places, models)
    out = tmp_path / "bundle"
    build_site_bundle(places, tiny_oof_dir, *tables, models=models, out_dir=out, tiers=tiers)
    (entry,) = json.loads((out / "models.json").read_text())
    want = tiers.query("model_key == 'fake' and prompt == 'P1' and split == 'block'")
    assert [t["tier"] for t in entry["tiers"]] == want["tier"].tolist()
    for got, row in zip(entry["tiers"], want.to_dict("records"), strict=True):
        assert got["n"] == row["n"]
        for k in ("median_km", "floor_median_km", "gain_km", "gain_ci_lo", "gain_ci_hi"):
            assert got[k] == pytest.approx(row[k], abs=1e-5), k


def test_models_carry_their_licence_note(
    tmp_path: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
    tables: Tables,
    models: dict[str, ModelSpec],  # noqa: F811
) -> None:
    noted = {"fake": dataclasses.replace(models["fake"], note="Research use only (test)")}
    for specs, want in ((models, ""), (noted, "Research use only (test)")):
        out = tmp_path / f"bundle-{bool(want)}"
        build_site_bundle(places, tiny_oof_dir, *tables, models=specs, out_dir=out)
        (entry,) = json.loads((out / "models.json").read_text())
        assert entry["note"] == want


def test_states_hide_numbers_for_small_states(bundle: Path) -> None:
    states = json.loads((bundle / "states.json").read_text())
    assert states["Tiny"]["fake"]["median_km"] is None
    assert states["Tiny"]["fake"]["n"] > 0
    big = states["Big"]["fake"]
    assert big["gain_km"] == pytest.approx(big["floor_median_km"] - big["median_km"], abs=0.1)


def test_bundle_command_writes_the_files(
    tmp_path: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
    tables: Tables,
    models: dict[str, ModelSpec],  # noqa: F811
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(__import__("manchitra.config").config.MODELS, "fake", models["fake"])
    places.to_parquet(tmp_path / "places.parquet", index=False)
    for name, table in zip(("scorecard", "by_state", "layers"), tables, strict=True):
        table.to_csv(tmp_path / f"{name}.csv", index=False)
    out = tmp_path / "site"
    args = ["bundle", "--oof", str(tiny_oof_dir), "--places", str(tmp_path / "places.parquet")]
    assert main([*args, "--tables", str(tmp_path), "--out", str(out)]) == 0
    for name in ("places.json", "models.json", "states.json", "pred/fake.bin", "pred/spelling.bin"):
        assert (out / name).is_file(), name
    by_tier(tiny_oof_dir, places, models).to_csv(tmp_path / "tiers.csv", index=False)
    assert main([*args, "--tables", str(tmp_path), "--out", str(out)]) == 0
    (entry,) = json.loads((out / "models.json").read_text())
    assert [t["tier"] for t in entry["tiers"]] == ["city", "town", "village"]


DATASET_FILES = [
    "README.md",
    "by_state.csv",
    "layers.csv",
    "models.json",
    "places.json",
    "pred/fake.bin",
    "pred/spelling.bin",
    "scorecard.csv",
    "states.json",
]


@pytest.fixture
def staged_inputs(tmp_path: Path, bundle: Path, tables: Tables) -> tuple[Path, Path, Path]:
    """The bundle with a second model that carries a note, the tables as csv, and a card."""
    entries = json.loads((bundle / "models.json").read_text())
    noted = {**entries[0], "key": "noted", "note": "Research use only (test)"}
    (bundle / "models.json").write_text(json.dumps([*entries, noted]))
    (bundle / "pred" / "noted.bin").write_bytes((bundle / "pred" / "fake.bin").read_bytes())
    folder = tmp_path / "tables"
    folder.mkdir()
    for name, table in zip(("scorecard", "by_state", "layers"), tables, strict=True):
        table.to_csv(folder / f"{name}.csv", index=False)
    card = tmp_path / "card.md"
    card.write_text("# card\n")
    return bundle, folder, card


def test_dataset_leaves_out_the_dots_of_a_model_with_a_note(
    tmp_path: Path, staged_inputs: tuple[Path, Path, Path]
) -> None:
    out = tmp_path / "dataset"
    assert stage_dataset(*staged_inputs, out) == ["pred/noted.bin"]
    got = sorted(p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file())
    assert got == DATASET_FILES
    assert (out / "README.md").read_text() == "# card\n"


def test_dataset_refuses_a_folder_that_is_not_empty(
    tmp_path: Path, staged_inputs: tuple[Path, Path, Path]
) -> None:
    out = tmp_path / "dataset"
    out.mkdir()
    (out / "old.txt").write_text("x")
    with pytest.raises(ValueError, match="not empty"):
        stage_dataset(*staged_inputs, out)


def test_dataset_command_stages_the_folder(
    tmp_path: Path, staged_inputs: tuple[Path, Path, Path]
) -> None:
    data, folder, card = staged_inputs
    out = tmp_path / "dataset"
    args = ["dataset", "--data", str(data), "--tables", str(folder), "--card", str(card)]
    assert main([*args, "--out", str(out)]) == 0
    assert not (out / "pred" / "noted.bin").exists()
    assert (out / "pred" / "fake.bin").is_file()


def test_site_numbers_round_to_the_same_whole_km_as_the_readme(
    tmp_path: Path,
    places: pd.DataFrame,  # noqa: F811
    tiny_oof_dir: Path,  # noqa: F811
    tables: Tables,
    models: dict[str, ModelSpec],  # noqa: F811
) -> None:
    card = tables[0].copy()
    card.loc[card.index[0], ["median_km", "gain_km"]] = [428.839, 61.455]
    out = tmp_path / "bundle"
    build_site_bundle(places, tiny_oof_dir, card, *tables[1:], models=models, out_dir=out)
    (entry,) = json.loads((out / "models.json").read_text())
    # The page shows Math.round(v); the README rounds the full value half up: 61, not 62.
    assert math.floor(entry["gain_km"] + 0.5) == 61
    assert math.floor(entry["median_km"] + 0.5) == 429

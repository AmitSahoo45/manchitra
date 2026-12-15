"""Task 10: the analysis pack for the statistics chat."""

import io
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from manchitra.analysis import (
    DECODERS,
    LAYER_COLUMNS,
    SCORECARD_COLUMNS,
    STATE_COLUMNS,
    TIER_COLUMNS,
)
from manchitra.cli import main
from manchitra.metrics import OOF_COLUMNS
from manchitra.pack import build_pack

CSV_COLUMNS = {
    "scorecard.csv": SCORECARD_COLUMNS,
    "by_state.csv": STATE_COLUMNS,
    "layers.csv": LAYER_COLUMNS,
    "tiers.csv": TIER_COLUMNS,
}
OOF_NAMES = (
    "fake__P1__block__dev",
    "fake__P1__block__eval",
    "fake__P1__block__eval__floor-ridge",
    "spelling-ridge__none__block",
)


def _oof(places: pd.DataFrame, layer: int, rng: np.random.Generator) -> pd.DataFrame:
    n = len(places)
    return pd.DataFrame(
        {
            "place_id": places["place_id"].to_numpy(),
            "layer": layer,
            "fold": np.arange(n) % 5,
            "pred_lat": places["lat"].to_numpy() + rng.normal(0, 1, n),
            "pred_lon": places["lon"].to_numpy() + rng.normal(0, 1, n),
            "err_km": rng.uniform(1, 900, n),
        }
    )[list(OOF_COLUMNS)]


@pytest.fixture
def results(tmp_path: Path, places: pd.DataFrame, rng: np.random.Generator) -> Path:
    """A results folder as the build leaves it, with activations beside it that must stay out."""
    root = tmp_path / "results"
    (root / "oof").mkdir(parents=True)
    places.to_parquet(root / "places_main.parquet", index=False)
    for name in OOF_NAMES:
        layer = -1 if "floor" in name or "spelling" in name else 3
        _oof(places, layer, rng).to_parquet(root / "oof" / f"{name}.parquet", index=False)
    for name, columns in CSV_COLUMNS.items():
        pd.DataFrame([dict.fromkeys(columns, 1)]).to_csv(root / name, index=False)
    (root / "runs.md").write_text("| Run (IST) | Model |\n|---|---|\n| 20261215-0200 | fake |\n")
    acts = tmp_path / "data" / "acts" / "fake" / "P1" / "dev"
    acts.mkdir(parents=True)
    np.save(acts / "layer_03.npy", np.zeros((len(places), 8), dtype=np.float16))
    return root


def _section(readme: str, heading: str) -> str:
    return readme.split(f"\n## {heading}\n", 1)[1].split("\n## ", 1)[0]


def test_pack_is_complete_and_small(results: Path, tmp_path: Path) -> None:
    path = build_pack(results, tmp_path / "pack")
    names = set(zipfile.ZipFile(path).namelist())
    oof = {f"oof/{n}.parquet" for n in OOF_NAMES}
    assert names == {"README.md", "runs.md", "places_main.parquet", *CSV_COLUMNS, *oof}
    assert path.stat().st_size < 50 * 2**20
    assert not any(n.startswith("data/") or "acts" in n or n.endswith(".npy") for n in names)


def test_readme_describes_every_column(results: Path, tmp_path: Path) -> None:
    pack = zipfile.ZipFile(build_pack(results, tmp_path / "pack"))
    readme = pack.read("README.md").decode()
    for name in pack.namelist():
        if name.endswith(".csv"):
            columns = pd.read_csv(io.BytesIO(pack.read(name))).columns
        elif name.endswith(".parquet"):
            columns = pd.read_parquet(io.BytesIO(pack.read(name))).columns
        else:
            continue
        section = _section(readme, "oof/*.parquet" if name.startswith("oof/") else name)
        for column in columns:
            line = next(x for x in section.splitlines() if x.startswith(f"| `{column}` |"))
            assert len(line.split("|")[2].strip()) > 10, (name, column)


def test_readme_says_how_the_floor_and_its_intervals_are_made(
    results: Path, tmp_path: Path
) -> None:
    """The statistics chat recomputes the scorecard from this README, so it must match analysis."""
    readme = zipfile.ZipFile(build_pack(results, tmp_path / "pack")).read("README.md").decode()
    card = _section(readme, "scorecard.csv")
    floor = next(x for x in card.splitlines() if x.startswith("| `floor_median_km` |"))
    for decoder in ("ridge", "gradient boosting", "nearest names"):
        assert decoder in floor
    for column in ("ci_lo", "gain_ci_lo"):
        line = next(x for x in card.splitlines() if x.startswith(f"| `{column}` |"))
        assert "states" in line and "cells" not in line, column
    assert "percentile" in readme and "10,000" in readme
    headroom = next(x for x in card.splitlines() if x.startswith("| `headroom_used` |"))
    assert "highest R²" in headroom
    oof = _section(readme, "oof/*.parquet")
    assert f"floor-<{'|'.join(DECODERS)}>" in oof
    assert "not the floor" in oof.split("spelling-<ridge|gbt>", 1)[1][:200]
    states = _section(readme, "by_state.csv")
    state_floor = next(x for x in states.splitlines() if x.startswith("| `floor_median_km` |"))
    assert "lowest median in the state" in state_floor  # not the decoder chosen over all India


def test_packed_oof_tables_keep_every_row_to_a_metre(results: Path, tmp_path: Path) -> None:
    pack = zipfile.ZipFile(build_pack(results, tmp_path / "pack"))
    for name in OOF_NAMES:
        packed = pd.read_parquet(io.BytesIO(pack.read(f"oof/{name}.parquet")))
        full = pd.read_parquet(results / "oof" / f"{name}.parquet")
        assert (
            packed[["place_id", "layer", "fold"]].to_numpy()
            == full[["place_id", "layer", "fold"]].to_numpy()
        ).all()
        np.testing.assert_allclose(
            packed[["pred_lat", "pred_lon"]], full[["pred_lat", "pred_lon"]], atol=1e-5
        )
        np.testing.assert_allclose(packed["err_km"], full["err_km"], atol=1e-3)


def test_pack_names_every_missing_file(results: Path, tmp_path: Path) -> None:
    (results / "layers.csv").unlink()
    (results / "runs.md").unlink()
    with pytest.raises(FileNotFoundError, match=r"runs\.md, layers\.csv"):
        build_pack(results, tmp_path / "pack")


def test_pack_refuses_a_column_it_cannot_describe(results: Path, tmp_path: Path) -> None:
    layers = pd.read_csv(results / "layers.csv").assign(mystery=0)
    layers.to_csv(results / "layers.csv", index=False)
    with pytest.raises(ValueError, match="mystery"):
        build_pack(results, tmp_path / "pack")


def test_pack_refuses_to_grow_past_its_limit(results: Path, tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="MB"):
        build_pack(results, tmp_path / "pack", max_bytes=1_000)
    assert not (tmp_path / "pack" / "manchitra-pack.zip").exists()


def test_pack_command_writes_the_zip(results: Path, tmp_path: Path) -> None:
    out = tmp_path / "pack"
    assert main(["pack", "--results", str(results), "--out", str(out)]) == 0
    assert zipfile.is_zipfile(out / "manchitra-pack.zip")

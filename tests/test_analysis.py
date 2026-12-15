"""Task 9: the scorecard, per-state numbers and the residual test."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from helpers import suffix_names_and_positions

from manchitra.analysis import (
    SCORECARD_COLUMNS,
    TIER_COLUMNS,
    beyond_spelling,
    by_state,
    by_tier,
    eval_at_layer,
    layer_curves,
    scorecard,
)
from manchitra.cli import main
from manchitra.config import ModelSpec
from manchitra.folds import make_folds
from manchitra.geo import cell_id, from_local_km, to_local_km
from manchitra.metrics import (
    OOF_COLUMNS,
    errors_km,
    headroom_used,
    paired_gain,
    r2_2d,
    summarize,
)

CENTRES = {"Big": (21.0, 80.0, 220), "Mid": (26.0, 75.0, 120), "Tiny": (12.0, 77.0, 20)}
DEV_NOISE = {0: 400.0, 1: 250.0, 2: 100.0, 3: 180.0}  # dev prefers layer 2
EVAL_NOISE = {1: 250.0, 2: 120.0, 3: 90.0}  # eval would prefer layer 3
FLOOR_NOISE = {"ridge": 300.0, "gbt": 350.0, "knn": 280.0}


@pytest.fixture
def places(rng: np.random.Generator) -> pd.DataFrame:
    """Three states; Tiny has fewer than 30 eval places."""
    frames = []
    for state, (lat0, lon0, n) in CENTRES.items():
        lat, lon = lat0 + rng.normal(0, 1.2, n), lon0 + rng.normal(0, 1.2, n)
        frames.append(pd.DataFrame({"state": state, "lat": lat, "lon": lon}))
    df = pd.concat(frames, ignore_index=True)
    df["place_id"] = np.arange(1, len(df) + 1, dtype=np.int64)
    df["name"] = [f"place{i}" for i in df["place_id"]]
    df["tier"] = rng.choice(["city", "town", "village"], len(df))
    df["namesake_count"] = 1  # the main set holds unique names only
    df["is_main"] = True
    df["pool"] = np.where(rng.random(len(df)) < 0.3, "dev", "eval")
    df["cell"] = [cell_id(a, b) for a, b in zip(df["lat"], df["lon"], strict=True)]
    return df


@pytest.fixture
def models() -> dict[str, ModelSpec]:
    return {"fake": ModelSpec("fake", "test/fake", "0" * 40, "global", 1.0, "bf16")}


def _oof(rows: pd.DataFrame, layer: int, noise: float, rng: np.random.Generator) -> pd.DataFrame:
    x, y = to_local_km(rows["lat"].to_numpy(dtype=float), rows["lon"].to_numpy(dtype=float))
    true = np.column_stack([x, y])
    pred = true + rng.normal(0, noise, true.shape)
    lat, lon = from_local_km(pred[:, 0], pred[:, 1])
    fold = make_folds(rows["cell"].to_numpy(), "block")
    return pd.DataFrame(
        {
            "place_id": rows["place_id"].to_numpy(dtype=np.int64),
            "layer": layer,
            "fold": fold,
            "pred_lat": lat,
            "pred_lon": lon,
            "err_km": errors_km(pred, true),
        }
    )[list(OOF_COLUMNS)]


@pytest.fixture
def tiny_oof_dir(tmp_path: Path, places: pd.DataFrame, rng: np.random.Generator) -> Path:
    """Probe and floor tables in the probe command's layout, for one fake model."""
    for pool, noise in (("dev", DEV_NOISE), ("eval", EVAL_NOISE)):
        rows = places[places["pool"] == pool]
        tag = f"fake__P1__block__{pool}"
        frames = [_oof(rows, layer, sd, rng) for layer, sd in noise.items()]
        pd.concat(frames, ignore_index=True).to_parquet(tmp_path / f"{tag}.parquet")
        for decoder, sd in FLOOR_NOISE.items():
            _oof(rows, -1, sd, rng).to_parquet(tmp_path / f"{tag}__floor-{decoder}.parquet")
    return tmp_path


def _block_row(card: pd.DataFrame) -> pd.Series:
    return card.query("model_key == 'fake' and split == 'block'").iloc[0]


def test_scorecard_pairs_each_model_with_the_floor(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    row = _block_row(scorecard(tiny_oof_dir, places, models))
    assert row.floor_median_km > 0
    assert row.gain_km == pytest.approx(row.floor_median_km - row.median_km)


def test_scorecard_has_the_design_columns(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    assert list(scorecard(tiny_oof_dir, places, models).columns) == list(SCORECARD_COLUMNS)


def test_scorecard_takes_the_layer_chosen_on_dev(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    row = _block_row(scorecard(tiny_oof_dir, places, models))
    assert row.layer == 2  # eval alone would pick layer 3
    oof = pd.read_parquet(tiny_oof_dir / "fake__P1__block__eval.parquet")
    assert row.median_km == pytest.approx(float(np.median(oof.query("layer == 2").err_km)))
    assert row.n == int((places["pool"] == "eval").sum())


def test_scorecard_uses_the_better_spelling_decoder(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    row = _block_row(scorecard(tiny_oof_dir, places, models))
    tables = [tiny_oof_dir / f"fake__P1__block__eval__floor-{d}.parquet" for d in FLOOR_NOISE]
    floors = [float(np.median(pd.read_parquet(t).err_km)) for t in tables]
    assert row.floor_median_km == pytest.approx(min(floors))


def test_scorecard_intervals_resample_whole_states(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    # Errors move together over regions, so the intervals resample states, not 0.5 degree cells.
    row = _block_row(scorecard(tiny_oof_dir, places, models))
    ev = eval_at_layer(tiny_oof_dir, places, "fake", "P1", "block")
    states = ev.rows["state"].to_numpy()
    want = summarize(ev.pred_km, ev.true_km, states)
    gain = paired_gain(ev.err, ev.floor_err, states)
    assert (row.ci_lo, row.ci_hi) == pytest.approx((want["ci_lo"], want["ci_hi"]))
    assert (row.gain_ci_lo, row.gain_ci_hi) == pytest.approx((gain["ci_lo"], gain["ci_hi"]))


def test_headroom_is_measured_against_the_spelling_decoder_with_the_best_r2(
    tiny_oof_dir: Path,
    places: pd.DataFrame,
    models: dict[str, ModelSpec],
    rng: np.random.Generator,
) -> None:
    # Nearest names can win on the median and still lose on R², when a few names land far off.
    # Headroom is an R² measure, so it is taken against the decoder with the highest R².
    tag = "fake__P1__block__eval"
    knn = _oof(places[places["pool"] == "eval"], -1, 30.0, rng)
    knn.loc[rng.random(len(knn)) < 0.1, "pred_lat"] += 25.0  # one name in ten, 2,800 km off
    knn.to_parquet(tiny_oof_dir / f"{tag}__floor-knn.parquet")
    row = _block_row(scorecard(tiny_oof_dir, places, models))
    ev = eval_at_layer(tiny_oof_dir, places, "fake", "P1", "block")
    r2 = {}
    for decoder in FLOOR_NOISE:
        table = pd.read_parquet(tiny_oof_dir / f"{tag}__floor-{decoder}.parquet")
        table = table.set_index("place_id").loc[ev.rows["place_id"]]
        x, y = to_local_km(table["pred_lat"].to_numpy(), table["pred_lon"].to_numpy())
        r2[decoder] = r2_2d(np.column_stack([x, y]), ev.true_km)
    knn_err = errors_km(np.column_stack(to_local_km(knn["pred_lat"], knn["pred_lon"])), ev.true_km)
    assert row.floor_median_km == pytest.approx(float(np.median(knn_err)))
    assert max(r2, key=lambda d: r2[d]) != "knn"
    want = headroom_used(r2_2d(ev.pred_km, ev.true_km), max(r2.values()))
    assert row.headroom_used == pytest.approx(want)


def test_hit_rates_sit_beside_the_best_spelling_decoder_at_each_distance(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    # Rule R3: the shares within 50, 100 and 250 km need a spelling-only share beside them, from
    # whichever spelling decoder does best at that distance.
    row = _block_row(scorecard(tiny_oof_dir, places, models))
    ev = eval_at_layer(tiny_oof_dir, places, "fake", "P1", "block")
    for km in (50, 100, 250):
        shares = []
        for decoder in FLOOR_NOISE:
            table = pd.read_parquet(
                tiny_oof_dir / f"fake__P1__block__eval__floor-{decoder}.parquet"
            )
            table = table.set_index("place_id").loc[ev.rows["place_id"]]
            x, y = to_local_km(table["pred_lat"].to_numpy(), table["pred_lon"].to_numpy())
            err = errors_km(np.column_stack([x, y]), ev.true_km)
            shares.append(float(np.mean(err <= km)))
        assert row[f"floor_within{km}"] == pytest.approx(max(shares)), km


def test_by_tier_pairs_each_tier_with_the_floor_and_a_state_interval(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    tiers = by_tier(tiny_oof_dir, places, models)
    assert list(tiers.columns) == list(TIER_COLUMNS)
    fake = tiers.query("model_key == 'fake' and split == 'block'")
    assert fake.tier.tolist() == ["city", "town", "village"]
    ev = eval_at_layer(tiny_oof_dir, places, "fake", "P1", "block")
    for row in fake.itertuples():
        idx = np.flatnonzero(ev.rows["tier"].to_numpy() == row.tier)
        g = paired_gain(ev.err[idx], ev.floor_err[idx], ev.rows["state"].to_numpy()[idx])
        assert row.n == len(idx)
        assert row.median_km == pytest.approx(float(np.median(ev.err[idx])))
        assert row.floor_median_km == pytest.approx(float(np.median(ev.floor_err[idx])))
        assert row.gain_km == pytest.approx(g["gain_km"])
        assert (row.gain_ci_lo, row.gain_ci_hi) == pytest.approx((g["ci_lo"], g["ci_hi"]))


def test_a_missing_floor_table_names_the_add_floor_command(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    (tiny_oof_dir / "fake__P1__block__eval__floor-knn.parquet").unlink()
    with pytest.raises(FileNotFoundError, match="manchitra add-floor"):
        eval_at_layer(tiny_oof_dir, places, "fake", "P1", "block")
    (tiny_oof_dir / "fake__P1__block__dev__floor-knn.parquet").unlink()
    with pytest.raises(FileNotFoundError, match="manchitra add-floor"):
        layer_curves(tiny_oof_dir, places, models)


def test_add_floor_writes_a_floor_on_the_probe_rows_and_folds(
    tiny_oof_dir: Path, places: pd.DataFrame, tmp_path: Path
) -> None:
    places = places.assign(
        name=suffix_names_and_positions(np.random.default_rng(0))[0][: len(places)]
    )
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path)
    for pool in ("dev", "eval"):
        (tiny_oof_dir / f"fake__P1__block__{pool}__floor-knn.parquet").unlink()
        # folds as another split would leave them: add-floor must read them, not remake them
        path = tiny_oof_dir / f"fake__P1__block__{pool}.parquet"
        probe = pd.read_parquet(path)
        ids = probe["place_id"].unique()
        shuffled = dict(zip(ids, np.random.default_rng(1).permutation(len(ids)) % 5, strict=True))
        probe.assign(fold=probe["place_id"].map(shuffled).astype("int64")).to_parquet(path)
    args = ["add-floor", "--oof", str(tiny_oof_dir), "--places", str(places_path)]
    assert main([*args, "--decoder", "knn"]) == 0
    for pool in ("dev", "eval"):
        probe = pd.read_parquet(tiny_oof_dir / f"fake__P1__block__{pool}.parquet")
        probe = probe[probe["layer"] == probe["layer"].iloc[0]]
        floor = pd.read_parquet(tiny_oof_dir / f"fake__P1__block__{pool}__floor-knn.parquet")
        assert list(floor.columns) == list(OOF_COLUMNS)
        assert floor["place_id"].tolist() == probe["place_id"].tolist()
        assert floor["fold"].tolist() == probe["fold"].tolist()
        assert (floor["layer"] == -1).all() and np.isfinite(floor["err_km"]).all()


def test_small_states_get_no_numbers(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    states = by_state(tiny_oof_dir, places, models)
    small, large = states.query("n < 30"), states.query("n >= 30")
    assert set(small.state) == {"Tiny"}
    assert small.median_km.isna().all() and small.gain_km.isna().all()
    assert large.median_km.notna().all() and large.gain_km.notna().all()
    np.testing.assert_allclose(large.gain_km, large.floor_median_km - large.median_km)


def test_state_gains_sit_beside_the_best_spelling_decoder_in_each_state(
    tiny_oof_dir: Path,
    places: pd.DataFrame,
    models: dict[str, ModelSpec],
    rng: np.random.Generator,
) -> None:
    # Nearest names can win over all of India and still lose badly in one state. A state's gain
    # is taken against the spelling decoder that does best in that state, so it is never inflated
    # by a decoder that happens to be weak there.
    tag = "fake__P1__block__eval"
    rows = places[places["pool"] == "eval"]
    knn = pd.concat(
        [_oof(rows[rows["state"] == s], -1, sd, rng) for s, sd in (("Big", 150.0), ("Mid", 900.0))]
        + [_oof(rows[rows["state"] == "Tiny"], -1, 150.0, rng)],
        ignore_index=True,
    )
    knn.to_parquet(tiny_oof_dir / f"{tag}__floor-knn.parquet")
    states = by_state(tiny_oof_dir, places, models).set_index("state")
    ev = eval_at_layer(tiny_oof_dir, places, "fake", "P1", "block")
    medians: dict[str, dict[str, float]] = {}
    for decoder in FLOOR_NOISE:
        table = pd.read_parquet(tiny_oof_dir / f"{tag}__floor-{decoder}.parquet")
        table = table.set_index("place_id").loc[ev.rows["place_id"]]
        x, y = to_local_km(table["pred_lat"].to_numpy(), table["pred_lon"].to_numpy())
        err = errors_km(np.column_stack([x, y]), ev.true_km)
        for state in ("Big", "Mid"):
            idx = np.flatnonzero(ev.rows["state"].to_numpy() == state)
            medians.setdefault(state, {})[decoder] = float(np.median(err[idx]))
    assert float(np.median(ev.floor_err)) == pytest.approx(float(np.median(ev.floor_errs[2])))
    assert min(medians["Mid"], key=lambda d: medians["Mid"][d]) != "knn"
    for state in ("Big", "Mid"):
        want = min(medians[state].values())
        assert states.loc[state, "floor_median_km"] == pytest.approx(want), state
        assert states.loc[state, "gain_km"] == pytest.approx(want - states.loc[state, "median_km"])


def test_beyond_spelling_sees_only_what_spelling_misses(rng: np.random.Generator) -> None:
    names, base = suffix_names_and_positions(rng)
    X = rng.normal(size=(600, 20))
    y = base + X @ rng.normal(size=(20, 2)) * 50
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    assert beyond_spelling(X, names, y, fold)["r2_x"] > 0.5
    assert beyond_spelling(rng.normal(size=(600, 20)), names, y, fold)["r2_x"] < 0.05


def test_layer_curves_mark_the_dev_choice(
    tiny_oof_dir: Path, places: pd.DataFrame, models: dict[str, ModelSpec]
) -> None:
    fake = layer_curves(tiny_oof_dir, places, models).query("model_key == 'fake'")
    assert list(fake.layer) == [0, 1, 2, 3]
    assert fake.loc[fake.is_best, "layer"].tolist() == [2]
    assert (fake.n == int((places["pool"] == "dev").sum())).all()
    np.testing.assert_allclose(fake.gain_km, fake.floor_median_km - fake.median_km)


def test_tables_command_writes_the_csv_files(
    tiny_oof_dir: Path,
    places: pd.DataFrame,
    models: dict[str, ModelSpec],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setitem(__import__("manchitra.config").config.MODELS, "fake", models["fake"])
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    out = tmp_path / "tables"
    args = ["tables", "--oof", str(tiny_oof_dir), "--places", str(places_path), "--out", str(out)]
    assert main(args) == 0
    card = pd.read_csv(out / "scorecard.csv")
    assert list(card.columns) == list(SCORECARD_COLUMNS) and card.model_key.tolist() == ["fake"]
    for name in ("by_state", "layers", "tiers"):
        assert len(pd.read_csv(out / f"{name}.csv")) > 0

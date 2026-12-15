"""Scorecard, per-state numbers and the residual test (design 7.7, 7.8 and 9; plan Task 9).

Reads the probe command's held-out tables: ``<model>__<prompt>__<split>__<pool>.parquet``, and
for the same rows ``<model>__<prompt>__<split>__<pool>__floor-<decoder>.parquet``. The layer is
the one with the lowest median error on dev (block split); every number comes from eval rows at
that layer. The floor is the best of the three spelling decoders on the same rows (design 7.5;
nearest names joined after the fresh review, results/review.md), by median error; headroom uses
the decoder with the highest R² instead. Intervals resample whole states, because errors move
together over regions.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt
import pandas as pd

from manchitra.config import ModelSpec
from manchitra.floor import Decoder, fit_oof_floor
from manchitra.geo import to_local_km
from manchitra.metrics import errors_km, headroom_used, paired_gain, r2_2d, summarize
from manchitra.probe import fit_oof
from manchitra.types import Scores

FloatArray = npt.NDArray[np.float64]

SCORECARD_COLUMNS = (
    "model_key", "family", "params_b", "quant", "prompt", "split", "layer", "n",
    "median_km", "ci_lo", "ci_hi", "within50", "within100", "within250",
    "floor_within50", "floor_within100", "floor_within250",
    "floor_median_km", "gain_km", "gain_ci_lo", "gain_ci_hi", "rel_gain",
    "r2_x", "r2_y", "headroom_used",
)  # fmt: skip
STATE_COLUMNS = (
    "model_key", "prompt", "split", "state", "n", "median_km", "floor_median_km", "gain_km",
)  # fmt: skip
LAYER_COLUMNS = (
    "model_key", "prompt", "layer", "n", "median_km", "floor_median_km", "gain_km", "rel_gain",
    "is_best",
)  # fmt: skip
TIER_COLUMNS = (
    "model_key", "prompt", "split", "tier", "n", "median_km", "floor_median_km", "gain_km",
    "gain_ci_lo", "gain_ci_hi",
)  # fmt: skip
TIERS = ("city", "town", "village")
DECODERS: tuple[Decoder, ...] = ("ridge", "gbt", "knn")


def _floor_table(oof_dir: Path, tag: str, decoder: Decoder) -> pd.DataFrame:
    """One spelling floor beside a probe table. The GPU job writes ridge and gbt only."""
    path = oof_dir / f"{tag}__floor-{decoder}.parquet"
    if not path.is_file():
        raise FileNotFoundError(
            f"{path}: missing; run `manchitra add-floor --decoder {decoder}` after the GPU run"
        )
    return pd.read_parquet(path)


def _tag(model: str, prompt: str, split: str, pool: str) -> str:
    return f"{model}__{prompt}__{split}__{pool}"


def _km(lat: pd.Series, lon: pd.Series) -> FloatArray:
    x, y = to_local_km(lat.to_numpy(dtype=float), lon.to_numpy(dtype=float))
    return np.column_stack([x, y])


def runs(oof_dir: Path, model: str) -> list[tuple[str, str]]:
    """The (prompt, split) pairs that have an eval table for this model."""
    out = []
    for path in sorted(oof_dir.glob(f"{model}__*__*__eval.parquet")):
        parts = path.stem.split("__")
        if len(parts) == 4:  # floor tables carry a fifth part
            out.append((parts[1], parts[2]))
    return out


def dev_layer(oof_dir: Path, model: str, prompt: str) -> int:
    """Lowest median error on dev, block split; P1's choice if this prompt has no dev table."""
    path = oof_dir / f"{_tag(model, prompt, 'block', 'dev')}.parquet"
    if not path.exists():
        path = oof_dir / f"{_tag(model, 'P1', 'block', 'dev')}.parquet"
    medians = pd.read_parquet(path).groupby("layer")["err_km"].median()
    layers = medians.index.to_numpy(dtype=np.int64)
    return int(layers[int(np.argmin(medians.to_numpy()))])


@dataclass(frozen=True)
class EvalAtLayer:
    """Eval rows at the dev-chosen layer, with the better floor on the same rows."""

    layer: int
    rows: pd.DataFrame  # place rows in prediction order
    pred_km: FloatArray
    floor_km: FloatArray  # the decoder with the lowest median error
    true_km: FloatArray
    err: FloatArray
    floor_err: FloatArray
    floor_r2: float  # the highest pooled R² of the three decoders, for headroom
    floor_errs: tuple[FloatArray, ...]  # every decoder's errors, for the hit rates


def eval_at_layer(
    oof_dir: Path, places: pd.DataFrame, model: str, prompt: str, split: str
) -> EvalAtLayer:
    """Read one model's eval table at the layer chosen on dev, paired with its floor."""
    tag = _tag(model, prompt, split, "eval")
    oof = pd.read_parquet(oof_dir / f"{tag}.parquet")
    layer = dev_layer(oof_dir, model, prompt)
    have = sorted(oof["layer"].unique())
    if layer not in have:
        if len(have) != 1:
            raise ValueError(f"{tag}: layer {layer} chosen on dev is not among {have}")
        layer = int(have[0])  # tables of other splits hold only the chosen layer
    probe = oof[oof["layer"] == layer]
    ids = probe["place_id"].to_numpy()
    rows = places.set_index("place_id").loc[ids].reset_index()
    true = _km(rows["lat"], rows["lon"])
    pred = _km(probe["pred_lat"], probe["pred_lon"])
    floors = []
    for decoder in DECODERS:
        table = _floor_table(oof_dir, tag, decoder).set_index("place_id")
        km = _km(*(table.loc[ids, c] for c in ("pred_lat", "pred_lon")))
        floors.append((float(np.median(errors_km(km, true))), km))
    floor_km = min(floors, key=lambda f: f[0])[1]
    return EvalAtLayer(
        layer=layer,
        rows=rows,
        pred_km=pred,
        floor_km=floor_km,
        true_km=true,
        err=errors_km(pred, true),
        floor_err=errors_km(floor_km, true),
        floor_r2=max(r2_2d(km, true) for _, km in floors),
        floor_errs=tuple(errors_km(km, true) for _, km in floors),
    )


def scorecard(oof_dir: Path, places: pd.DataFrame, models: Mapping[str, ModelSpec]) -> pd.DataFrame:
    """One row per model, prompt and split, with the columns of design 9."""
    records: list[dict[str, Any]] = []
    for key, spec in models.items():
        for prompt, split in runs(oof_dir, key):
            ev = eval_at_layer(oof_dir, places, key, prompt, split)
            blocks = ev.rows["state"].to_numpy()
            s = summarize(ev.pred_km, ev.true_km, blocks)
            g = paired_gain(ev.err, ev.floor_err, blocks)
            records.append(
                {
                    "model_key": key,
                    "family": spec.family,
                    "params_b": spec.params_b,
                    "quant": spec.quant,
                    "prompt": prompt,
                    "split": split,
                    "layer": ev.layer,
                    **s,
                    **{
                        f"floor_within{km}": max(float(np.mean(e <= km)) for e in ev.floor_errs)
                        for km in (50, 100, 250)
                    },
                    "floor_median_km": float(np.median(ev.floor_err)),
                    "gain_km": g["gain_km"],
                    "gain_ci_lo": g["ci_lo"],
                    "gain_ci_hi": g["ci_hi"],
                    "rel_gain": g["rel_gain"],
                    "headroom_used": headroom_used(r2_2d(ev.pred_km, ev.true_km), ev.floor_r2),
                }
            )
    return pd.DataFrame(records, columns=list(SCORECARD_COLUMNS))


def by_state(
    oof_dir: Path, places: pd.DataFrame, models: Mapping[str, ModelSpec], *, min_n: int = 30
) -> pd.DataFrame:
    """Median error and gain per state, beside the spelling decoder with the lowest median in
    that state (the one chosen over all of India can be weak in one state). States with fewer
    than min_n eval places get NaN."""
    records: list[dict[str, Any]] = []
    for key in models:
        for prompt, split in runs(oof_dir, key):
            ev = eval_at_layer(oof_dir, places, key, prompt, split)
            for state, idx in ev.rows.groupby("state").indices.items():
                n = len(idx)
                med = float(np.median(ev.err[idx])) if n >= min_n else float("nan")
                flo = (
                    min(float(np.median(e[idx])) for e in ev.floor_errs)
                    if n >= min_n
                    else float("nan")
                )
                records.append(
                    {
                        "model_key": key,
                        "prompt": prompt,
                        "split": split,
                        "state": state,
                        "n": n,
                        "median_km": med,
                        "floor_median_km": flo,
                        "gain_km": flo - med,
                    }
                )
    return pd.DataFrame(records, columns=list(STATE_COLUMNS))


def by_tier(oof_dir: Path, places: pd.DataFrame, models: Mapping[str, ModelSpec]) -> pd.DataFrame:
    """Median error and gain per tier (city, town, village), paired interval over states."""
    records: list[dict[str, Any]] = []
    for key in models:
        for prompt, split in runs(oof_dir, key):
            ev = eval_at_layer(oof_dir, places, key, prompt, split)
            tier = ev.rows["tier"].to_numpy()
            states = ev.rows["state"].to_numpy()
            for name in TIERS:
                idx = np.flatnonzero(tier == name)
                if len(idx) == 0:
                    continue
                g = paired_gain(ev.err[idx], ev.floor_err[idx], states[idx])
                records.append(
                    {
                        "model_key": key,
                        "prompt": prompt,
                        "split": split,
                        "tier": name,
                        "n": len(idx),
                        "median_km": float(np.median(ev.err[idx])),
                        "floor_median_km": float(np.median(ev.floor_err[idx])),
                        "gain_km": g["gain_km"],
                        "gain_ci_lo": g["ci_lo"],
                        "gain_ci_hi": g["ci_hi"],
                    }
                )
    return pd.DataFrame(records, columns=list(TIER_COLUMNS))


def layer_curves(
    oof_dir: Path, places: pd.DataFrame, models: Mapping[str, ModelSpec]
) -> pd.DataFrame:
    """Median error per layer on dev (block split) beside the better floor; the choice marked."""
    records: list[dict[str, Any]] = []
    for key in models:
        for path in sorted(oof_dir.glob(f"{key}__*__block__dev.parquet")):
            parts = path.stem.split("__")
            if len(parts) != 4:
                continue
            prompt = parts[1]
            oof = pd.read_parquet(path)
            floors = [_floor_table(oof_dir, path.stem, d)["err_km"] for d in DECODERS]
            floor_med = min(float(np.median(f)) for f in floors)
            best = dev_layer(oof_dir, key, prompt)
            for lay in np.unique(oof["layer"].to_numpy(dtype=np.int64)).tolist():
                group = oof[oof["layer"] == lay]
                med = float(np.median(group["err_km"]))
                records.append(
                    {
                        "model_key": key,
                        "prompt": prompt,
                        "layer": int(lay),
                        "n": len(group),
                        "median_km": med,
                        "floor_median_km": floor_med,
                        "gain_km": floor_med - med,
                        "rel_gain": (floor_med - med) / floor_med,
                        "is_best": int(lay) == best,
                    }
                )
    return pd.DataFrame(records, columns=list(LAYER_COLUMNS))


def beyond_spelling(
    X: npt.NDArray[np.floating],
    names: Sequence[str],
    y_km: FloatArray,
    fold: npt.NDArray[np.int64],
) -> Scores:
    """A probe fitted to what the floor could not explain (design 7.8, residual test).

    The floor is the better spelling decoder on these rows; its held-out residuals are the
    target. R² per coordinate is the share of that leftover the activations explain. The km
    figures read each residual as an offset on the local grid; the bootstrap is over rows.
    """
    y = np.asarray(y_km, dtype=np.float64)
    fold = np.asarray(fold, dtype=np.int64)
    fits = [fit_oof_floor(names, y, fold, decoder=d) for d in DECODERS]
    floor = min(fits, key=lambda r: float(np.median(errors_km(r.pred_km, y))))
    resid = y - floor.pred_km
    res = fit_oof(np.asarray(X), resid, fold)
    return summarize(res.pred_km, resid, np.arange(len(y)))

"""Scores, paired gain over the floor, headroom, and the bootstrap over blocks.

Errors are haversine km after converting grid km back to degrees. Intervals are 95%
percentile intervals from resampling whole blocks with replacement (10,000 draws, seed 0); the
published tables pass states as the blocks.
A resample is represented by how many times each block was drawn; the median of the expanded
sample is then a weighted median with integer weights.
"""

from __future__ import annotations

import numpy as np
import numpy.typing as npt
import pandas as pd

from manchitra.geo import from_local_km, haversine_km
from manchitra.types import Gain, OofResult, Scores

OOF_COLUMNS = ("place_id", "layer", "fold", "pred_lat", "pred_lon", "err_km")

FloatArray = npt.NDArray[np.float64]


def _boot_counts(
    blocks: npt.NDArray[np.generic], *, n_boot: int, seed: int
) -> npt.NDArray[np.int64]:
    """(n_boot, n_blocks): times each block is drawn in each resample."""
    n_blocks = len(np.unique(blocks))
    rng = np.random.default_rng(seed)
    draws = rng.integers(0, n_blocks, size=(n_boot, n_blocks))
    return np.stack([np.bincount(d, minlength=n_blocks) for d in draws]).astype(np.int64)


def _boot_medians(
    values: FloatArray, blocks: npt.NDArray[np.generic], counts: npt.NDArray[np.int64]
) -> FloatArray:
    """Per resample, the median of `values` with each row repeated as often as its block was
    drawn (same as numpy.median of that sample). The values are sorted once for every draw."""
    order = np.argsort(values, kind="stable")
    v = values[order]
    _, inverse = np.unique(blocks, return_inverse=True)
    rows = inverse[order]
    out = np.empty(len(counts), dtype=np.float64)
    for i, c in enumerate(counts):
        cum = np.cumsum(c[rows])
        total = int(cum[-1])
        lo = v[np.searchsorted(cum, (total - 1) // 2, side="right")]
        hi = v[np.searchsorted(cum, total // 2, side="right")]
        out[i] = (lo + hi) / 2.0
    return out


def errors_km(pred_km: FloatArray, true_km: FloatArray) -> FloatArray:
    """Haversine km between predicted and true grid positions."""
    plat, plon = from_local_km(pred_km[:, 0], pred_km[:, 1])
    tlat, tlon = from_local_km(true_km[:, 0], true_km[:, 1])
    return haversine_km(plat, plon, tlat, tlon)


def _r2(pred: FloatArray, true: FloatArray) -> float:
    ss_res = float(np.sum((true - pred) ** 2))
    ss_tot = float(np.sum((true - true.mean()) ** 2))
    return 1.0 - ss_res / ss_tot if ss_tot > 0 else float("nan")


def r2_2d(pred_km: FloatArray, true_km: FloatArray) -> float:
    """R² of the 2-D position, pooled over both coordinates."""
    ss_res = float(np.sum((true_km - pred_km) ** 2))
    ss_tot = float(np.sum((true_km - true_km.mean(axis=0)) ** 2))
    return 1.0 - ss_res / ss_tot if ss_tot > 0 else float("nan")


def summarize(
    pred_km: FloatArray,
    true_km: FloatArray,
    blocks: npt.NDArray[np.generic],
    *,
    n_boot: int = 10_000,
    seed: int = 0,
) -> Scores:
    """Median error with a block-bootstrap interval, hit rates and R² per coordinate."""
    pred_km = np.asarray(pred_km, dtype=np.float64)
    true_km = np.asarray(true_km, dtype=np.float64)
    err = errors_km(pred_km, true_km)
    boot = _boot_medians(err, blocks, _boot_counts(blocks, n_boot=n_boot, seed=seed))
    return Scores(
        n=len(err),
        median_km=float(np.median(err)),
        ci_lo=float(np.percentile(boot, 2.5)),
        ci_hi=float(np.percentile(boot, 97.5)),
        within50=float(np.mean(err <= 50.0)),
        within100=float(np.mean(err <= 100.0)),
        within250=float(np.mean(err <= 250.0)),
        r2_x=_r2(pred_km[:, 0], true_km[:, 0]),
        r2_y=_r2(pred_km[:, 1], true_km[:, 1]),
    )


def paired_gain(
    err_model: FloatArray,
    err_floor: FloatArray,
    blocks: npt.NDArray[np.generic],
    *,
    n_boot: int = 10_000,
    seed: int = 0,
) -> Gain:
    """Floor median minus model median, with an interval from the same block resamples."""
    err_model = np.asarray(err_model, dtype=np.float64)
    err_floor = np.asarray(err_floor, dtype=np.float64)
    floor_median = float(np.median(err_floor))
    gain = floor_median - float(np.median(err_model))
    counts = _boot_counts(blocks, n_boot=n_boot, seed=seed)
    boot = _boot_medians(err_floor, blocks, counts) - _boot_medians(err_model, blocks, counts)
    return Gain(
        gain_km=gain,
        ci_lo=float(np.percentile(boot, 2.5)),
        ci_hi=float(np.percentile(boot, 97.5)),
        rel_gain=gain / floor_median,
    )


def headroom_used(r2_probe: float, r2_floor: float) -> float:
    """Share of the room above the floor that the probe recovers."""
    return (r2_probe - r2_floor) / (1.0 - r2_floor)


def oof_frame(
    place_ids: npt.NDArray[np.int64], layer: int, result: OofResult, true_km: FloatArray
) -> pd.DataFrame:
    """Held-out predictions in the results/oof schema (design 9). The floor uses layer -1."""
    lat, lon = from_local_km(result.pred_km[:, 0], result.pred_km[:, 1])
    return pd.DataFrame(
        {
            "place_id": np.asarray(place_ids, dtype=np.int64),
            "layer": np.full(len(place_ids), layer, dtype=np.int64),
            "fold": result.fold.astype(np.int64),
            "pred_lat": lat,
            "pred_lon": lon,
            "err_km": errors_km(result.pred_km, np.asarray(true_km, dtype=np.float64)),
        }
    )[list(OOF_COLUMNS)]

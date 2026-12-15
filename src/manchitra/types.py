"""Types shared by modules."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, TypedDict

import numpy as np
import numpy.typing as npt

Tier = Literal["city", "town", "village"]
Pool = Literal["dev", "eval", "none"]
Split = Literal["block", "random", "state"]


@dataclass(frozen=True)
class OofResult:
    """Held-out predictions: every row is predicted by a decoder that never saw it."""

    pred_km: npt.NDArray[np.float64]  # (n, 2): x_east, y_north on the local grid
    fold: npt.NDArray[np.int64]  # (n,)
    alpha: npt.NDArray[np.float64]  # (n_folds,): ridge strength per fold; NaN if not ridge


class Scores(TypedDict):
    n: int
    median_km: float
    ci_lo: float
    ci_hi: float
    within50: float
    within100: float
    within250: float
    r2_x: float
    r2_y: float


class Gain(TypedDict):
    gain_km: float
    ci_lo: float
    ci_hi: float
    rel_gain: float

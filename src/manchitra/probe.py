"""Held-out linear probe: activation -> position on the local km grid.

Per fold: a StandardScaler fitted on the training rows only, then RidgeCV with one strength
for both coordinates, chosen inside the training rows by efficient leave-one-out.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
import numpy.typing as npt
from sklearn.linear_model import RidgeCV
from sklearn.preprocessing import StandardScaler

from manchitra.types import OofResult

ALPHAS: npt.NDArray[np.float64] = np.logspace(0, 6, 13)


def fit_oof(
    X: npt.NDArray[np.floating],
    y_km: npt.NDArray[np.floating],
    fold: npt.NDArray[np.int64],
    *,
    alphas: Sequence[float] | npt.NDArray[np.float64] = ALPHAS,
) -> OofResult:
    """Predict every row from a probe trained on the other folds."""
    X = np.asarray(X)
    y = np.asarray(y_km, dtype=np.float64)
    fold = np.asarray(fold, dtype=np.int64)
    pred = np.full((len(X), 2), np.nan)
    folds = np.unique(fold)
    chosen = np.empty(len(folds))
    for i, f in enumerate(folds):
        test = fold == f
        scaler = StandardScaler().fit(X[~test])
        model = RidgeCV(alphas=np.asarray(alphas, dtype=np.float64)).fit(
            scaler.transform(X[~test]), y[~test]
        )
        pred[test] = model.predict(scaler.transform(X[test]))
        chosen[i] = float(model.alpha_)
    return OofResult(pred_km=pred, fold=fold, alpha=chosen)

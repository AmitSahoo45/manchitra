"""Spelling-only decoders: what the letters of a name give away about its position.

Same folds and target as the probe. Features are character n-grams of the name (TF-IDF,
fitted on the training fold only). Three decoders: ridge and gradient boosting on 256 SVD
components (1- to 4-grams), and nearest names: the coordinate-wise median position of the five
training names closest in 1- to 5-grams (cosine), the decoder an independent review found
strongest on dev. The best of the three on the same rows is the floor (design 7.5).
Also the two reference points of design 7.7: the centre of India and the centre of the state,
both taken from the training fold.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Literal

import numpy as np
import numpy.typing as npt
from sklearn.decomposition import TruncatedSVD
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import RidgeCV
from sklearn.neighbors import NearestNeighbors

from manchitra.types import OofResult

FloatArray = npt.NDArray[np.float64]
Decoder = Literal["ridge", "gbt", "knn"]
SVD_COMPONENTS = 256
KNN_NEIGHBOURS = 5
# Ridge strengths for the spelling floor. Wider than the probe's grid (probe.ALPHAS) at the low end:
# on the pilot the floor chose the probe's lowest strength in every fold.
FLOOR_ALPHAS: npt.NDArray[np.float64] = np.logspace(-4, 6, 21)


def _vectorizer(longest: int = 4) -> TfidfVectorizer:
    return TfidfVectorizer(
        analyzer="char_wb", ngram_range=(1, longest), lowercase=True, sublinear_tf=True
    )


def fit_oof_floor(
    names: Sequence[str],
    y_km: FloatArray,
    fold: npt.NDArray[np.int64],
    *,
    decoder: Decoder = "ridge",
) -> OofResult:
    """Predict every row's position from its name alone, with decoders trained on other folds."""
    names_arr = np.asarray(list(names), dtype=object)
    y = np.asarray(y_km, dtype=np.float64)
    fold = np.asarray(fold, dtype=np.int64)
    pred = np.full((len(names_arr), 2), np.nan)
    folds = np.unique(fold)
    alpha = np.full(len(folds), np.nan)
    for i, f in enumerate(folds):
        test = fold == f
        vec = _vectorizer(5 if decoder == "knn" else 4).fit(names_arr[~test])
        x_train, x_test = vec.transform(names_arr[~test]), vec.transform(names_arr[test])
        if decoder == "ridge":
            model = RidgeCV(alphas=FLOOR_ALPHAS).fit(x_train, y[~test])
            pred[test] = model.predict(x_test)
            alpha[i] = float(model.alpha_)
        elif decoder == "gbt":
            n_comp = min(SVD_COMPONENTS, x_train.shape[1] - 1)
            svd = TruncatedSVD(n_comp, random_state=0).fit(x_train)
            z_train, z_test = svd.transform(x_train), svd.transform(x_test)
            for k in range(2):
                gbt = HistGradientBoostingRegressor(random_state=0).fit(z_train, y[~test, k])
                pred[test, k] = gbt.predict(z_test)
        elif decoder == "knn":
            nn = NearestNeighbors(n_neighbors=KNN_NEIGHBOURS, metric="cosine", algorithm="brute")
            _, idx = nn.fit(x_train).kneighbors(x_test)
            pred[test] = np.median(y[~test][idx], axis=1)
        else:
            raise ValueError(f"unknown decoder: {decoder}")
    return OofResult(pred_km=pred, fold=fold, alpha=alpha)


def centre_guess_oof(
    y_km: FloatArray,
    fold: npt.NDArray[np.int64],
    *,
    state: npt.NDArray[np.generic] | None = None,
) -> FloatArray:
    """Held-out centre guess: the training mean, or the training mean of the same state.

    A state with no training rows in a fold falls back to the training mean.
    """
    y = np.asarray(y_km, dtype=np.float64)
    fold = np.asarray(fold, dtype=np.int64)
    pred = np.full_like(y, np.nan)
    for f in np.unique(fold):
        test = fold == f
        centre = y[~test].mean(axis=0)
        pred[test] = centre
        if state is None:
            continue
        st = np.asarray(state)
        for s in np.unique(st[test]):
            train_s = ~test & (st == s)
            if train_s.any():
                pred[test & (st == s)] = y[train_s].mean(axis=0)
    return pred

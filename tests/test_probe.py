from typing import Any

import numpy as np
import pytest
from sklearn.preprocessing import StandardScaler

from manchitra.folds import make_folds
from manchitra.probe import ALPHAS, fit_oof


def test_recovers_a_linear_map(rng: np.random.Generator) -> None:
    X = rng.normal(size=(600, 20))
    W = rng.normal(size=(20, 2))
    y = X @ W * 100 + rng.normal(size=(600, 2))
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    err = np.hypot(*(fit_oof(X, y, fold).pred_km - y).T)
    assert np.median(err) < 5


def test_shuffled_targets_fall_to_the_centre_guess(rng: np.random.Generator) -> None:
    X = rng.normal(size=(600, 20))
    y = rng.normal(size=(600, 2)) * 300
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    err = np.hypot(*(fit_oof(X, y, fold).pred_km - y).T)
    assert np.median(err) >= 0.9 * np.median(np.hypot(*(y - y.mean(0)).T))


def test_result_carries_folds_and_one_strength_per_fold(rng: np.random.Generator) -> None:
    X = rng.normal(size=(200, 5))
    y = rng.normal(size=(200, 2))
    fold = make_folds(rng.integers(0, 40, 200).astype(str), "block")
    res = fit_oof(X, y, fold)
    assert res.pred_km.shape == (200, 2)
    assert np.array_equal(res.fold, fold)
    assert res.alpha.shape == (5,)
    assert set(res.alpha) <= set(ALPHAS)
    assert len(ALPHAS) == 13 and ALPHAS[0] == 1.0 and ALPHAS[-1] == 1e6


def test_a_held_out_row_never_trains_its_own_prediction(rng: np.random.Generator) -> None:
    X = rng.normal(size=(300, 5))
    y = rng.normal(size=(300, 2)) * 100
    fold = make_folds(rng.integers(0, 50, 300).astype(str), "block")
    base = fit_oof(X, y, fold).pred_km
    y2 = y.copy()
    y2[fold == 0] += 10_000.0  # poison the targets of fold 0 only
    moved = fit_oof(X, y2, fold).pred_km
    assert np.allclose(base[fold == 0], moved[fold == 0])


def test_scaler_is_fitted_on_training_rows_only(
    rng: np.random.Generator, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[int] = []

    class SpyScaler(StandardScaler):
        def fit(self, X: Any, y: Any = None, sample_weight: Any = None) -> "SpyScaler":
            seen.append(len(X))
            return super().fit(X, y, sample_weight)

    monkeypatch.setattr("manchitra.probe.StandardScaler", SpyScaler)
    fold = np.repeat(np.arange(5), 40)
    fit_oof(rng.normal(size=(200, 6)), rng.normal(size=(200, 2)), fold)
    assert seen == [160] * 5

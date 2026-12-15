from typing import Any

import numpy as np
import pytest
from helpers import suffix_names_and_positions
from sklearn.feature_extraction.text import TfidfVectorizer

from manchitra import floor
from manchitra.floor import FLOOR_ALPHAS, centre_guess_oof, fit_oof_floor
from manchitra.folds import make_folds
from manchitra.probe import ALPHAS


def test_floor_learns_suffix_regions(rng: np.random.Generator) -> None:
    letters = list("abdgklmnrst")
    pur = ["".join(rng.choice(letters, 4)) + "pur" for _ in range(300)]
    halli = ["".join(rng.choice(letters, 4)) + "halli" for _ in range(300)]
    y = np.vstack([rng.normal((-500, 300), 40, (300, 2)), rng.normal((400, -600), 40, (300, 2))])
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    err = np.hypot(*(fit_oof_floor(pur + halli, y, fold).pred_km - y).T)
    assert np.median(err) < 150 < np.median(np.hypot(*(y - y.mean(0)).T))


@pytest.mark.parametrize("decoder", ["ridge", "gbt", "knn"])
def test_every_decoder_beats_the_centre(rng: np.random.Generator, decoder: str) -> None:
    names, y = suffix_names_and_positions(rng)
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    res = fit_oof_floor(names, y, fold, decoder=decoder)  # type: ignore[arg-type]
    assert res.pred_km.shape == (600, 2) and np.isfinite(res.pred_km).all()
    assert np.median(np.hypot(*(res.pred_km - y).T)) < 150
    assert len(res.alpha) == 5
    if decoder != "ridge":
        assert np.isnan(res.alpha).all()


def test_nearest_names_decoder_takes_the_median_of_the_five_closest_training_names() -> None:
    # Five training copies of the test name sit at known places; every other name shares no
    # letters with it. The prediction is the coordinate-wise median of those five positions.
    twins = [(10.0, 50.0), (20.0, 40.0), (30.0, 30.0), (40.0, 20.0), (500.0, -900.0)]
    others = [("qwxz" + "vy" * (i % 7 + 1), (-2_000.0 - i, 3_000.0 + i)) for i in range(40)]
    names = ["kolapur"] * 5 + [n for n, _ in others] + ["kolapur"]
    y = np.array(twins + [p for _, p in others] + [(0.0, 0.0)])
    fold = np.array([0] * 5 + [2] * len(others) + [1])
    res = fit_oof_floor(names, y, fold, decoder="knn")
    assert np.allclose(res.pred_km[-1], [30.0, 30.0])


@pytest.mark.parametrize("decoder", ["ridge", "gbt", "knn"])
def test_floor_sees_only_training_names(rng: np.random.Generator, decoder: str) -> None:
    # A held-out name's prediction must not change when other folds' targets stay fixed
    # and its own fold's targets are poisoned.
    names, y = suffix_names_and_positions(rng)
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    base = fit_oof_floor(names, y, fold, decoder=decoder).pred_km  # type: ignore[arg-type]
    y2 = y.copy()
    y2[fold == 2] += 5_000.0
    again = fit_oof_floor(names, y2, fold, decoder=decoder).pred_km  # type: ignore[arg-type]
    assert np.allclose(base[fold == 2], again[fold == 2])


def test_tfidf_is_fitted_on_training_names_only(
    rng: np.random.Generator, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[int] = []

    class SpyVectorizer(TfidfVectorizer):
        def fit(self, raw_documents: Any, y: Any = None) -> "SpyVectorizer":
            seen.append(len(raw_documents))
            return super().fit(raw_documents, y)

    monkeypatch.setattr("manchitra.floor.TfidfVectorizer", SpyVectorizer)
    names, y = suffix_names_and_positions(rng)
    fold = np.repeat(np.arange(5), 120)
    for decoder in ("ridge", "gbt", "knn"):
        seen.clear()
        fit_oof_floor(names, y, fold, decoder=decoder)  # type: ignore[arg-type]
        assert seen == [480] * 5


def test_centre_guesses(rng: np.random.Generator) -> None:
    y = np.vstack([rng.normal((-500, 0), 10, (100, 2)), rng.normal((500, 0), 10, (100, 2))])
    state = np.array(["A"] * 100 + ["B"] * 100)
    fold = make_folds(rng.integers(0, 40, 200).astype(str), "block")
    india = centre_guess_oof(y, fold)
    by_state = centre_guess_oof(y, fold, state=state)
    assert np.median(np.hypot(*(india - y).T)) > 400
    assert np.median(np.hypot(*(by_state - y).T)) < 30


def test_ridge_floor_has_its_own_wider_grid(
    rng: np.random.Generator, monkeypatch: pytest.MonkeyPatch
) -> None:
    # The pilot floor chose the lowest probe strength (1.0) in every fold, so the floor's grid
    # reaches further down; the probe keeps its own grid.
    assert np.allclose(FLOOR_ALPHAS, np.logspace(-4, 6, 21))
    assert np.allclose(ALPHAS, np.logspace(0, 6, 13))
    grids: list[np.ndarray] = []
    real = floor.RidgeCV

    def spy(*, alphas: Any) -> Any:
        grids.append(np.asarray(alphas))
        return real(alphas=alphas)

    monkeypatch.setattr("manchitra.floor.RidgeCV", spy)
    names, y = suffix_names_and_positions(rng)
    fold = make_folds(rng.integers(0, 60, 600).astype(str), "block")
    res = fit_oof_floor(names, y, fold)
    assert len(grids) == 5 and all(np.array_equal(g, FLOOR_ALPHAS) for g in grids)
    assert all(np.isclose(a, FLOOR_ALPHAS).any() for a in res.alpha)

import inspect

import numpy as np
import pytest

from manchitra.geo import to_local_km
from manchitra.metrics import headroom_used, paired_gain, r2_2d, summarize


def test_metrics_known_values() -> None:
    assert headroom_used(0.9, 0.6) == pytest.approx(0.75)
    g = paired_gain(np.full(200, 90.0), np.full(200, 100.0), np.repeat(np.arange(20), 10))
    assert (g["gain_km"], g["ci_lo"], g["ci_hi"], g["rel_gain"]) == pytest.approx(
        (10, 10, 10, 0.10)
    )


def test_summarize_measures_haversine_errors() -> None:
    lat = np.array([20.0, 21.0, 22.0, 23.0])
    lon = np.array([80.0, 81.0, 82.0, 83.0])
    true = np.column_stack(to_local_km(lat, lon))
    pred = np.column_stack(to_local_km(lat + 1.0, lon))  # 1 degree north: 111.195 km
    s = summarize(pred, true, np.array([0, 1, 2, 3]), n_boot=200)
    assert s["n"] == 4
    assert s["median_km"] == pytest.approx(111.195, abs=0.01)
    assert s["ci_lo"] == pytest.approx(111.195, abs=0.01)
    assert s["ci_hi"] == pytest.approx(111.195, abs=0.01)
    assert (s["within50"], s["within100"], s["within250"]) == (0.0, 0.0, 1.0)


def test_summarize_r2_and_interval(rng: np.random.Generator) -> None:
    true = rng.normal(size=(400, 2)) * 500
    pred = true + rng.normal(size=(400, 2)) * 50
    s = summarize(pred, true, np.repeat(np.arange(80), 5))
    assert 0.98 < s["r2_x"] < 1.0 and 0.98 < s["r2_y"] < 1.0
    assert s["ci_lo"] < s["median_km"] < s["ci_hi"]


def test_paired_gain_resamples_blocks_together(rng: np.random.Generator) -> None:
    err_floor = rng.gamma(2.0, 100.0, 500)
    err_model = err_floor * 0.8
    g = paired_gain(err_model, err_floor, np.repeat(np.arange(100), 5))
    assert g["gain_km"] == pytest.approx(0.2 * np.median(err_floor))
    assert g["ci_lo"] > 0
    assert g["rel_gain"] == pytest.approx(0.2)


def test_bootstrap_matches_a_direct_resample(rng: np.random.Generator) -> None:
    # The weighted-median shortcut must equal the median of the expanded resample, for blocks
    # given in any order and of unequal sizes.
    err = rng.gamma(2.0, 100.0, 60)
    blocks = rng.permutation(np.repeat(np.arange(12), 5))[np.r_[0:60, 0:7]]
    err = np.r_[err, err[:7] + 1.0]
    from manchitra.metrics import _boot_counts, _boot_medians

    counts = _boot_counts(blocks, n_boot=50, seed=3)
    _, inverse = np.unique(blocks, return_inverse=True)
    want = [np.median(np.repeat(err, c[inverse])) for c in counts]
    np.testing.assert_allclose(_boot_medians(err, blocks, counts), want)


def test_r2_2d_pools_both_coordinates() -> None:
    true = np.array([[0.0, 0.0], [2.0, 0.0], [0.0, 4.0], [2.0, 4.0]])
    assert r2_2d(true.copy(), true) == pytest.approx(1.0)
    assert r2_2d(np.tile(true.mean(axis=0), (4, 1)), true) == pytest.approx(0.0)
    # 1 km error on every x: residual 4; spread 4 (x) + 16 (y) = 20
    assert r2_2d(true + np.array([1.0, 0.0]), true) == pytest.approx(1 - 4 / 20)


def test_intervals_take_ten_thousand_draws() -> None:
    # At 1,000 draws a 2.5% bound moved by several km between seeds (review of 15 Dec), enough
    # to flip the sign of an interval's end. Both interval functions share the same default.
    for f in (summarize, paired_gain):
        assert inspect.signature(f).parameters["n_boot"].default == 10_000

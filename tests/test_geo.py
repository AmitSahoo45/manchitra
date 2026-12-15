import numpy as np
import pytest

from manchitra.geo import cell_id, direction_8, from_local_km, haversine_km, to_local_km


def test_haversine_known_values() -> None:
    assert haversine_km(0, 0, 1, 0) == pytest.approx(111.195, abs=0.01)
    assert haversine_km(28.6139, 77.2090, 19.0760, 72.8777) == pytest.approx(1148, abs=3)


def test_haversine_arrays() -> None:
    out = haversine_km(
        np.array([0.0, 0.0]), np.array([0.0, 0.0]), np.array([1.0, 0.0]), np.array([0.0, 0.0])
    )
    assert isinstance(out, np.ndarray)
    assert out == pytest.approx([111.195, 0.0], abs=0.01)


def test_local_grid_round_trip() -> None:
    assert to_local_km(22.0, 79.0) == pytest.approx((0.0, 0.0), abs=1e-9)
    assert from_local_km(*to_local_km(20.2961, 85.8245)) == pytest.approx(
        (20.2961, 85.8245), abs=1e-9
    )


def test_local_grid_arrays_round_trip() -> None:
    lat, lon = np.array([8.5, 34.1]), np.array([76.9, 74.8])
    back = from_local_km(*to_local_km(lat, lon))
    assert np.allclose(back[0], lat) and np.allclose(back[1], lon)


def test_cells_and_directions() -> None:
    assert cell_id(20.2961, 85.8245) == "40_171"
    assert cell_id(20.5, 86.0) == "41_172"
    assert direction_8(20, 80, 21, 81) == "north-east"
    assert direction_8(20, 80, 19, 80) == "south"


def test_all_eight_directions() -> None:
    expected = {
        (1, 0): "north",
        (1, 1): "north-east",
        (0, 1): "east",
        (-1, 1): "south-east",
        (-1, 0): "south",
        (-1, -1): "south-west",
        (0, -1): "west",
        (1, -1): "north-west",
    }
    for (dlat, dlon), name in expected.items():
        assert direction_8(20, 80, 20 + dlat, 80 + dlon) == name

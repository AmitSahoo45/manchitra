from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from manchitra.store import ActivationStore, aligned, write_layer


def test_store_guards(tmp_path: Path) -> None:
    ids = np.arange(10)
    write_layer(tmp_path, 1, np.full((10, 4), 7e4, dtype=np.float32), ids)
    assert ActivationStore.open(tmp_path).manifest["dtype"]["1"] == "float32"
    with pytest.raises(ValueError, match="NaN or infinite"):
        write_layer(tmp_path, 2, np.full((10, 4), np.nan, dtype=np.float32), ids)
    with pytest.raises(ValueError, match="do not match"):
        aligned(ActivationStore.open(tmp_path), pd.DataFrame({"place_id": ids[::-1]}))


def test_small_values_are_stored_as_float16(tmp_path: Path) -> None:
    ids = np.arange(3)
    write_layer(tmp_path, 0, np.ones((3, 2), dtype=np.float32), ids)
    store = ActivationStore.open(tmp_path)
    assert store.manifest["dtype"]["0"] == "float16"
    assert store.layer(0).dtype == np.float16
    aligned(store, pd.DataFrame({"place_id": ids}))


def test_store_refuses_infinite_values_and_other_rows(tmp_path: Path) -> None:
    ids = np.arange(4)
    with pytest.raises(ValueError, match="NaN or infinite"):
        write_layer(tmp_path, 0, np.full((4, 2), np.inf, dtype=np.float32), ids)
    write_layer(tmp_path, 0, np.zeros((4, 2), dtype=np.float32), ids)
    with pytest.raises(ValueError, match="place ids differ"):
        write_layer(tmp_path, 1, np.zeros((4, 2), dtype=np.float32), ids + 1)
    with pytest.raises(ValueError, match="do not match"):
        aligned(ActivationStore.open(tmp_path), pd.DataFrame({"place_id": ids[:3]}))

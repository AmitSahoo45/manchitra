"""Activation files and their manifest.

Layout of one store directory:
    layer_NN.npy    float16, shape (places, width); float32 when a value would overflow float16
    manifest.json   place ids in row order, layers, dtype per layer, and run metadata
The GPU side writes a store; the CPU side opens it and refuses rows that do not match.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, TypedDict

import numpy as np
import numpy.typing as npt
import pandas as pd

FLOAT16_MAX = float(np.finfo(np.float16).max)
MANIFEST = "manifest.json"


class Manifest(TypedDict, total=False):
    place_ids: list[int]
    layers: list[int]
    dtype: dict[str, str]
    model_key: str
    n_layers: int
    d_model: int
    repo_id: str
    revision: str
    quant: str
    prompt_key: str
    selection: dict[str, Any]
    versions: dict[str, str]
    time: str


def layer_path(out_dir: Path, layer: int) -> Path:
    return Path(out_dir) / f"layer_{layer:02d}.npy"


def read_manifest(out_dir: Path) -> Manifest | None:
    path = Path(out_dir) / MANIFEST
    if not path.exists():
        return None
    data: Manifest = json.loads(path.read_text(encoding="utf-8"))
    return data


def write_manifest(out_dir: Path, manifest: Manifest) -> None:
    path = Path(out_dir) / MANIFEST
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    tmp.replace(path)


def write_layer(
    out_dir: Path, layer: int, values: npt.NDArray[np.floating], place_ids: npt.NDArray[np.integer]
) -> None:
    """Write one layer. NaN or infinite values raise; overflow keeps float32 and says so."""
    values = np.asarray(values)
    ids = [int(i) for i in np.asarray(place_ids)]
    if values.ndim != 2 or len(values) != len(ids):
        raise ValueError(f"layer {layer}: shape {values.shape} does not match {len(ids)} place ids")
    if not np.isfinite(values).all():
        raise ValueError(f"layer {layer}: NaN or infinite activations")
    out_dir = Path(out_dir)
    manifest = read_manifest(out_dir) or Manifest(place_ids=ids, layers=[], dtype={})
    if manifest.get("place_ids", ids) != ids:
        raise ValueError(f"layer {layer}: place ids differ from the store's manifest")
    dtype = np.float16 if float(np.abs(values).max(initial=0.0)) <= FLOAT16_MAX else np.float32
    out_dir.mkdir(parents=True, exist_ok=True)
    np.save(layer_path(out_dir, layer), values.astype(dtype))
    manifest["place_ids"] = ids
    manifest["layers"] = sorted(set(manifest.get("layers", [])) | {layer})
    manifest.setdefault("dtype", {})[str(layer)] = np.dtype(dtype).name
    write_manifest(out_dir, manifest)


@dataclass(frozen=True)
class ActivationStore:
    out_dir: Path
    manifest: Manifest

    @classmethod
    def open(cls, out_dir: Path) -> ActivationStore:
        manifest = read_manifest(Path(out_dir))
        if manifest is None:
            raise FileNotFoundError(f"no {MANIFEST} in {out_dir}")
        return cls(Path(out_dir), manifest)

    @property
    def place_ids(self) -> npt.NDArray[np.int64]:
        return np.asarray(self.manifest["place_ids"], dtype=np.int64)

    def layer(self, i: int) -> npt.NDArray[np.floating]:
        if i not in self.manifest.get("layers", []):
            raise KeyError(f"layer {i} not in store {self.out_dir}")
        arr: npt.NDArray[np.floating] = np.load(layer_path(self.out_dir, i))
        return arr


def aligned(store: ActivationStore, places: pd.DataFrame) -> None:
    """Raise unless the store's rows are exactly these places, in this order."""
    expected = places["place_id"].to_numpy(dtype=np.int64)
    got = store.place_ids
    if len(expected) != len(got) or not np.array_equal(expected, got):
        raise ValueError(
            f"activation rows ({len(got)}) do not match the place table rows ({len(expected)}) "
            "in content or order"
        )

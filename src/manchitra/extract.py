"""Last-token extraction in resumable shards.

Each shard of `shard_size` prompts is encoded batch by batch and written to
out_dir/shards/NNNNN/ with a DONE marker last. A rerun skips finished shards, refuses shards
whose place ids differ, and at the end merges the shards into one file per layer.
"""

from __future__ import annotations

import shutil
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt

from manchitra.adapters import ModelAdapter
from manchitra.store import Manifest, read_manifest, write_layer, write_manifest

DONE = "DONE"


def _shard_dir(out_dir: Path, s: int) -> Path:
    return out_dir / "shards" / f"{s:05d}"


def extract(
    adapter: ModelAdapter,
    prompts: Sequence[str],
    place_ids: npt.NDArray[np.integer],
    layers: Sequence[int],
    out_dir: Path,
    *,
    batch_size: int = 64,
    shard_size: int = 2048,
    meta: Mapping[str, Any] | None = None,
    progress: Callable[[int, int], None] | None = None,
) -> None:
    """Encode every prompt at the given layers and write an ActivationStore to out_dir.

    progress, if given, is called with (prompts done, total) after each batch.
    """
    out_dir = Path(out_dir)
    ids = np.asarray(place_ids, dtype=np.int64)
    if len(ids) != len(prompts):
        raise ValueError("prompts and place ids differ in length")
    starts = list(range(0, len(prompts), shard_size))
    for s, start in enumerate(starts):
        end = min(start + shard_size, len(prompts))
        sd = _shard_dir(out_dir, s)
        if (sd / DONE).exists():
            if not np.array_equal(np.load(sd / "place_ids.npy"), ids[start:end]):
                raise ValueError(f"shard {s} holds other place ids; use a fresh out_dir")
            continue
        parts: dict[int, list[npt.NDArray[np.float32]]] = {layer: [] for layer in layers}
        for b in range(start, end, batch_size):
            out = adapter.encode(prompts[b : min(b + batch_size, end)], layers)
            for layer in layers:
                parts[layer].append(np.asarray(out[layer], dtype=np.float32))
            if progress is not None:
                progress(min(b + batch_size, end), len(prompts))
        sd.mkdir(parents=True, exist_ok=True)
        for layer in layers:
            np.save(sd / f"layer_{layer:02d}.npy", np.concatenate(parts[layer]))
        np.save(sd / "place_ids.npy", ids[start:end])
        (sd / DONE).write_text("ok", encoding="utf-8")

    for layer in layers:
        values = np.concatenate(
            [np.load(_shard_dir(out_dir, s) / f"layer_{layer:02d}.npy") for s in range(len(starts))]
        )
        write_layer(out_dir, layer, values, ids)
    manifest = read_manifest(out_dir) or Manifest()
    if meta:
        manifest.update(dict(meta))  # type: ignore[typeddict-item]
    write_manifest(out_dir, manifest)
    shutil.rmtree(out_dir / "shards", ignore_errors=True)

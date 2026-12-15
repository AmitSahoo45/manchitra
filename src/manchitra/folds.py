"""Fold ids for the three splits.

- block: whole 0.5 degree cells are held out together (headline split).
- random: single places.
- state: one fold per state.
"""

from __future__ import annotations

import numpy as np
import numpy.typing as npt
import pandas as pd

from manchitra.types import Split


def make_folds(
    groups: npt.NDArray[np.generic], split: Split, *, n_splits: int = 5, seed: int = 0
) -> npt.NDArray[np.int64]:
    """One fold id per row. Rows that share a group always share a fold (block, state)."""
    groups = np.asarray(groups)
    if split == "random":
        rng = np.random.default_rng(seed)
        order = rng.permutation(len(groups))
        fold = np.empty(len(groups), dtype=np.int64)
        fold[order] = np.arange(len(groups)) % n_splits
        return fold

    uniq, inverse_any, sizes = np.unique(groups, return_inverse=True, return_counts=True)
    inverse: npt.NDArray[np.int64] = np.asarray(inverse_any, dtype=np.int64)
    if split == "state":
        return inverse
    if split != "block":
        raise ValueError(f"unknown split: {split}")
    if len(uniq) < n_splits:
        raise ValueError(f"need at least {n_splits} blocks, got {len(uniq)}")

    # Visit blocks in a seeded random order; give each to the fold with the fewest rows so far.
    rng = np.random.default_rng(seed)
    block_fold = np.empty(len(uniq), dtype=np.int64)
    load = np.zeros(n_splits, dtype=np.int64)
    for b in rng.permutation(len(uniq)):
        f = int(np.argmin(load))
        block_fold[b] = f
        load[f] += sizes[b]
    out: npt.NDArray[np.int64] = block_fold[inverse]
    return out


def fold_groups(rows: pd.DataFrame, split: Split) -> npt.NDArray[np.generic]:
    """What make_folds groups by: the state for the state split, the 0.5 degree cell otherwise."""
    return rows["state" if split == "state" else "cell"].to_numpy()

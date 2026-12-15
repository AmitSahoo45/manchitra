import numpy as np
import pytest

from manchitra.folds import make_folds


def test_no_block_on_both_sides() -> None:
    groups = np.repeat(np.arange(40).astype(str), 15)
    for split in ("block", "state"):
        fold = make_folds(groups, split)
        for f in np.unique(fold):
            assert not set(groups[fold == f]) & set(groups[fold != f])


def test_block_folds_are_balanced_and_seeded(rng: np.random.Generator) -> None:
    groups = rng.integers(0, 300, 3000).astype(str)
    fold = make_folds(groups, "block")
    sizes = np.bincount(fold)
    assert len(sizes) == 5 and sizes.min() > 0.9 * sizes.max()
    assert np.array_equal(fold, make_folds(groups, "block", seed=0))
    assert not np.array_equal(fold, make_folds(groups, "block", seed=1))


def test_state_split_gives_one_fold_per_group() -> None:
    groups = np.array(["b", "a", "c", "a", "b"])
    fold = make_folds(groups, "state")
    assert len(np.unique(fold)) == 3
    assert fold[1] == fold[3] and fold[0] == fold[4]


def test_random_split_uses_every_row_once() -> None:
    groups = np.zeros(103).astype(str)
    fold = make_folds(groups, "random")
    assert sorted(np.bincount(fold).tolist()) == [20, 20, 21, 21, 21]


def test_too_few_blocks_is_an_error() -> None:
    with pytest.raises(ValueError, match="blocks"):
        make_folds(np.array(["a", "b", "c"]), "block")


def test_fold_groups_follow_the_split() -> None:
    import pandas as pd

    from manchitra.folds import fold_groups

    rows = pd.DataFrame({"cell": ["a", "a", "b"], "state": ["X", "Y", "Y"]})
    assert list(fold_groups(rows, "state")) == ["X", "Y", "Y"]
    assert list(fold_groups(rows, "block")) == ["a", "a", "b"]
    assert list(fold_groups(rows, "random")) == ["a", "a", "b"]

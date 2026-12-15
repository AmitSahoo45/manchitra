from collections.abc import Sequence
from pathlib import Path

import numpy as np
import pytest
import torch

from manchitra.adapters import FakeAdapter, last_token_index
from manchitra.config import MODELS, TEMPLATES, render
from manchitra.extract import extract
from manchitra.store import ActivationStore


class InterruptAfter:
    """Wraps an adapter; raises KeyboardInterrupt once `shards` shards of prompts were encoded."""

    def __init__(self, inner: FakeAdapter, shards: int, shard_size: int = 1024) -> None:
        self.inner = inner
        self.n_layers = inner.n_layers
        self.d_model = inner.d_model
        self.limit = shards * shard_size
        self.seen = 0

    def encode(self, prompts: Sequence[str], layers: Sequence[int]) -> dict[int, np.ndarray]:
        if self.seen >= self.limit:
            raise KeyboardInterrupt
        self.seen += len(prompts)
        return self.inner.encode(prompts, layers)


def test_last_token_index() -> None:
    m = torch.tensor([[1, 1, 1, 0, 0], [1, 1, 1, 1, 1]])
    assert last_token_index(m).tolist() == [2, 4]
    with pytest.raises(ValueError, match="starts with padding"):
        last_token_index(torch.tensor([[0, 1, 1]]))  # left padding
    with pytest.raises(ValueError, match="position 0"):
        last_token_index(torch.tensor([[1, 0, 0]]))  # name at position 0


def test_last_token_index_refuses_holes() -> None:
    with pytest.raises(ValueError, match="not right padded"):
        last_token_index(torch.tensor([[1, 0, 1, 0]]))


def test_render_keeps_the_name_last() -> None:
    assert render("P1", "Balasore").endswith("Balasore")
    assert render("P1", "Balasore") == "In India, there is a place called Balasore"
    assert TEMPLATES["P0"] == "{name}"


def test_render_refuses_a_template_that_hides_the_name(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(TEMPLATES, "BAD", "{name}, India")
    with pytest.raises(ValueError, match="does not end"):
        render("BAD", "Balasore")


def test_models_pin_revisions() -> None:
    assert {"llama31-8b", "qwen3-8b", "sarvam-m", "mistral-small-24b-base"} <= set(MODELS)
    for spec in MODELS.values():
        assert len(spec.revision) == 40, spec.key
        assert spec.family in ("indian", "global")
        assert not spec.trust_remote_code


def test_only_the_non_commercial_model_carries_a_licence_note() -> None:
    notes = {key: spec.note for key, spec in MODELS.items() if spec.note}
    assert notes == {"sarvam-1": "Research use only (Sarvam AI Research License)"}


def test_fake_adapter_is_deterministic() -> None:
    fake = FakeAdapter(n_layers=4, d_model=8)
    a = fake.encode(["x", "y"], [0, 4])
    b = fake.encode(["y"], [4])
    assert a[4].shape == (2, 8) and a[4].dtype == np.float32
    assert np.array_equal(a[4][1], b[4][0])
    assert not np.array_equal(a[0][0], a[4][0])


def test_resume_gives_the_same_rows_as_one_pass(tmp_path: Path) -> None:
    fake = FakeAdapter(n_layers=4, d_model=8)
    prompts = [f"p{i}" for i in range(5000)]
    ids = np.arange(5000)
    extract(fake, prompts, ids, [0, 2], tmp_path / "a", shard_size=1024)
    with pytest.raises(KeyboardInterrupt):
        extract(
            InterruptAfter(fake, shards=2), prompts, ids, [0, 2], tmp_path / "b", shard_size=1024
        )
    extract(fake, prompts, ids, [0, 2], tmp_path / "b", shard_size=1024)
    a, b = ActivationStore.open(tmp_path / "a"), ActivationStore.open(tmp_path / "b")
    assert np.array_equal(a.layer(2), b.layer(2)) and np.array_equal(b.place_ids, ids)
    assert np.allclose(b.layer(2)[4321], fake.encode(["p4321"], [2])[2][0], atol=1e-3)


def test_resume_refuses_other_rows(tmp_path: Path) -> None:
    fake = FakeAdapter(n_layers=2, d_model=4)
    prompts = [f"p{i}" for i in range(3000)]
    with pytest.raises(KeyboardInterrupt):
        extract(
            InterruptAfter(fake, shards=1), prompts, np.arange(3000), [1], tmp_path, shard_size=1024
        )
    with pytest.raises(ValueError, match="other place ids"):
        extract(fake, prompts, np.arange(3000)[::-1].copy(), [1], tmp_path, shard_size=1024)


def test_extract_records_metadata(tmp_path: Path) -> None:
    fake = FakeAdapter(n_layers=2, d_model=4)
    extract(fake, ["a", "b"], np.array([7, 9]), [0, 1], tmp_path, meta={"prompt_key": "P1"})
    store = ActivationStore.open(tmp_path)
    assert store.manifest["prompt_key"] == "P1"
    assert store.manifest["layers"] == [0, 1]
    assert not (tmp_path / "shards").exists()


def test_extract_reports_progress(tmp_path: Path) -> None:
    fake = FakeAdapter(n_layers=1, d_model=4)
    seen: list[tuple[int, int]] = []
    prompts = [f"p{i}" for i in range(10)]
    extract(
        fake,
        prompts,
        np.arange(10),
        [1],
        tmp_path,
        batch_size=4,
        shard_size=8,
        progress=lambda done, total: seen.append((done, total)),
    )
    assert seen == [(4, 10), (8, 10), (10, 10)]

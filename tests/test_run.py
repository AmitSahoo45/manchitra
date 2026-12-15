import json
from collections.abc import Sequence
from importlib import metadata
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from test_cli import _synthetic_places

from manchitra.cli import main
from manchitra.config import MODELS
from manchitra.geo import to_local_km
from manchitra.probe import ALPHAS
from manchitra.run import run_model, select_rows
from manchitra.store import ActivationStore, aligned


class PositionAdapter:
    """Layer L carries the true position with noise that shrinks as L grows (layer 3 is best)."""

    def __init__(self, places: pd.DataFrame, n_layers: int = 4, d_model: int = 16) -> None:
        self.n_layers, self.d_model = n_layers, d_model
        x, y = to_local_km(places["lat"].to_numpy(), places["lon"].to_numpy())
        self.pos = {f"In India, there is a place called {n}": (a, b)
                    for n, a, b in zip(places["name"], x, y, strict=True)}  # fmt: skip
        self.rng = np.random.default_rng(0)

    def noise(self, prompt: str, layer: int) -> float:
        return {0: 400.0, 1: 200.0, 2: 80.0, 3: 20.0, 4: 60.0}[layer]

    def encode(self, prompts: Sequence[str], layers: Sequence[int]) -> dict[int, np.ndarray]:
        out = {}
        for layer in layers:
            rows = []
            for p in prompts:
                noise = self.noise(p, layer)
                x, y = self.pos[p]
                v = self.rng.normal(size=self.d_model)
                v[0], v[1] = (
                    (x + self.rng.normal() * noise) / 100,
                    (y + self.rng.normal() * noise) / 100,
                )
                rows.append(v)
            out[layer] = np.asarray(rows, dtype=np.float32)
        return out


class PoolAdapter(PositionAdapter):
    """Layer 3 is best for dev places and layer 2 for eval places."""

    def __init__(self, places: pd.DataFrame) -> None:
        super().__init__(places)
        dev = places.loc[places["pool"] == "dev", "name"]
        self.dev = {f"In India, there is a place called {n}" for n in dev}

    def noise(self, prompt: str, layer: int) -> float:
        if prompt in self.dev:
            return {0: 400.0, 1: 200.0, 2: 80.0, 3: 20.0, 4: 60.0}[layer]
        return {0: 400.0, 1: 200.0, 2: 20.0, 3: 80.0, 4: 60.0}[layer]


def test_run_model_writes_an_aligned_store(tmp_path: Path, rng: np.random.Generator) -> None:
    places = _synthetic_places(rng, n=600)
    spec = MODELS["qwen3-8b"]
    out = run_model(spec, places, "P1", pools=["dev"], tiers=["town", "village"], layers="all",
                    out_root=tmp_path, adapter=PositionAdapter(places))  # fmt: skip
    assert out == tmp_path / "qwen3-8b" / "P1" / "dev"
    store = ActivationStore.open(out)
    assert store.manifest["layers"] == [0, 1, 2, 3, 4]
    assert store.manifest["selection"] == {"pools": ["dev"], "tiers": ["town", "village"]}
    assert store.manifest["repo_id"] == spec.repo_id and store.manifest["revision"] == spec.revision
    aligned(store, select_rows(places, ["dev"], ["town", "village"]))


def test_probe_dev_then_eval_reports_the_gate(
    tmp_path: Path, rng: np.random.Generator, capsys: pytest.CaptureFixture[str]
) -> None:
    places = _synthetic_places(rng, n=600)
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    spec = MODELS["qwen3-8b"]
    adapter = PositionAdapter(places)
    dev = run_model(spec, places, "P1", pools=["dev"], tiers=None, layers="all",
                    out_root=tmp_path / "acts", adapter=adapter)  # fmt: skip
    res = tmp_path / "results"
    assert main(["probe", "--acts", str(dev), "--places", str(places_path), "--out", str(res)]) == 0
    curve = pd.read_csv(res / "layers" / "qwen3-8b__P1__block__dev.csv")
    assert {"layer", "median_km", "floor_median_km", "gain_km", "rel_gain"} <= set(curve.columns)
    assert int(curve.loc[curve.is_best, "layer"].item()) == 3

    ev = run_model(spec, places, "P1", pools=["eval"], tiers=None, layers=[2, 3, 4],
                   out_root=tmp_path / "acts", adapter=adapter)  # fmt: skip
    dev_curve = str(res / "layers" / "qwen3-8b__P1__block__dev.csv")
    code = main(["probe", "--acts", str(ev), "--places", str(places_path), "--out", str(res),
                 "--best-layer-from", dev_curve])  # fmt: skip
    assert code == 0
    gate = json.loads((res / "gates" / "qwen3-8b__P1__block__eval.json").read_text())
    assert gate["layer"] == 3
    assert gate["rel_gain"] > 0.15 and gate["gain_ci_lo"] > 0 and gate["g1_pass"] is True
    assert gate["shuffled_median_km"] > 0.8 * gate["centre_median_km"]
    oof = pd.read_parquet(res / "oof" / "qwen3-8b__P1__block__eval.parquet")
    assert set(oof.layer) == {2, 3, 4}
    assert len(oof) == 3 * int((places.pool == "eval").sum())
    printed = capsys.readouterr().out
    assert "spelling" in printed
    assert "fitted layer 4 (5 of 5)" in printed  # per-layer progress while the dev probe runs

    # Each fold's ridge strength is saved for the probe and the ridge floor.
    alphas = curve["alphas"].map(lambda text: [float(a) for a in text.split(";")])
    assert alphas.map(len).eq(5).all()
    assert all(np.isclose(a, ALPHAS).any() for row in alphas for a in row)
    assert curve["floor_alphas"].map(lambda text: len(text.split(";"))).eq(5).all()
    # The library versions that produced the gate are recorded with it.
    assert {"numpy", "pandas", "scikit-learn", "pyarrow"} <= set(gate["versions"])
    for pkg in ("scipy", "tokenizers", "huggingface-hub"):  # also part of every probe number
        try:
            metadata.version(pkg)
        except metadata.PackageNotFoundError:
            continue
        assert pkg in gate["versions"], pkg
    # Probe and floors are scored on the same places, in the same order, with the same folds.
    for pool in ("dev", "eval"):
        probe = pd.read_parquet(res / "oof" / f"qwen3-8b__P1__block__{pool}.parquet")
        for decoder in ("ridge", "gbt"):
            name = f"qwen3-8b__P1__block__{pool}__floor-{decoder}.parquet"
            floor = pd.read_parquet(res / "oof" / name)
            for _, part in probe.groupby("layer"):
                assert part["place_id"].tolist() == floor["place_id"].tolist()
                assert part["fold"].tolist() == floor["fold"].tolist()


def test_the_layer_is_chosen_on_dev_even_when_eval_prefers_another(
    tmp_path: Path, rng: np.random.Generator
) -> None:
    places = _synthetic_places(rng, n=600)
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    spec, adapter, res = MODELS["qwen3-8b"], PoolAdapter(places), tmp_path / "results"
    dev = run_model(spec, places, "P1", pools=["dev"], tiers=None, layers="all",
                    out_root=tmp_path / "acts", adapter=adapter)  # fmt: skip
    main(["probe", "--acts", str(dev), "--places", str(places_path), "--out", str(res)])
    ev = run_model(spec, places, "P1", pools=["eval"], tiers=None, layers=[2, 3, 4],
                   out_root=tmp_path / "acts", adapter=adapter)  # fmt: skip
    dev_curve = str(res / "layers" / "qwen3-8b__P1__block__dev.csv")
    main(["probe", "--acts", str(ev), "--places", str(places_path), "--out", str(res),
          "--best-layer-from", dev_curve])  # fmt: skip
    eval_curve = pd.read_csv(res / "layers" / "qwen3-8b__P1__block__eval.csv")
    assert int(eval_curve.loc[eval_curve["median_km"].idxmin(), "layer"]) == 2  # eval's own pick
    gate = json.loads((res / "gates" / "qwen3-8b__P1__block__eval.json").read_text())
    assert gate["layer"] == 3  # chosen on dev


def test_extract_command_reports_loading_and_progress(
    tmp_path: Path,
    rng: np.random.Generator,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    places = _synthetic_places(rng, n=600)
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    monkeypatch.setattr("manchitra.run.make_adapter", lambda spec: PositionAdapter(places))
    code = main(["extract", "--model", "qwen3-8b", "--places", str(places_path), "--pool", "dev",
                 "--out", str(tmp_path / "acts"), "--batch-size", "8"])  # fmt: skip
    assert code == 0
    printed = capsys.readouterr().out
    assert "loading qwen3-8b" in printed
    n = int((places.pool == "dev").sum())
    steps = [line for line in printed.splitlines() if " prompts" in line]
    assert 2 <= len(steps) <= 11  # about one line per tenth of the work, not one per batch
    assert f"{n:,} of {n:,} prompts" in steps[-1]


def test_probe_refuses_a_changed_place_table(tmp_path: Path, rng: np.random.Generator) -> None:
    places = _synthetic_places(rng, n=600)
    dev = run_model(MODELS["qwen3-8b"], places, "P1", pools=["dev"], tiers=None, layers=[1],
                    out_root=tmp_path, adapter=PositionAdapter(places))  # fmt: skip
    changed = places.copy()
    changed.loc[changed.pool == "dev", "pool"] = "eval"
    changed.loc[changed.index[:200], "pool"] = "dev"
    path = tmp_path / "changed.parquet"
    changed.to_parquet(path, index=False)
    with pytest.raises(ValueError, match="do not match"):
        main(["probe", "--acts", str(dev), "--places", str(path), "--out", str(tmp_path / "r")])


def test_state_split_holds_out_whole_states(tmp_path: Path, rng: np.random.Generator) -> None:
    places = _synthetic_places(rng, n=600)
    places_path = tmp_path / "places.parquet"
    places.to_parquet(places_path, index=False)
    dev = run_model(MODELS["qwen3-8b"], places, "P1", pools=["dev"], tiers=None, layers=[2, 3],
                    out_root=tmp_path / "acts", adapter=PositionAdapter(places))  # fmt: skip
    res = tmp_path / "results"
    args = ["probe", "--acts", str(dev), "--places", str(places_path), "--out", str(res)]
    assert main([*args, "--split", "state"]) == 0
    for table in ("qwen3-8b__P1__state__dev", "qwen3-8b__P1__state__dev__floor-ridge"):
        oof = pd.read_parquet(res / "oof" / f"{table}.parquet").merge(places, on="place_id")
        folds = oof.groupby("state")["fold"].nunique()
        assert (folds == 1).all() and oof["fold"].nunique() == places["state"].nunique()

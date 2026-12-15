"""One model end to end on the GPU side: select places, render prompts, extract activations."""

from __future__ import annotations

import platform
from collections.abc import Callable, Sequence
from datetime import datetime
from importlib import metadata
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

import pandas as pd

from manchitra.adapters import HFAdapter, HookAdapter, ModelAdapter
from manchitra.config import ModelSpec, render
from manchitra.extract import extract

IST = ZoneInfo("Asia/Kolkata")


def select_rows(
    places: pd.DataFrame, pools: Sequence[str], tiers: Sequence[str] | None = None
) -> pd.DataFrame:
    """Rows of the given pools (and tiers, if given), in place-table order."""
    keep = places["pool"].isin(list(pools))
    if tiers is not None:
        keep &= places["tier"].isin(list(tiers))
    return places[keep].reset_index(drop=True)


def versions() -> dict[str, str]:
    out = {"python": platform.python_version()}
    pkgs = ("manchitra", "numpy", "pandas", "pyarrow", "scikit-learn", "scipy", "torch")
    for pkg in (
        *pkgs,
        "transformers",
        "tokenizers",
        "huggingface-hub",
        "bitsandbytes",
        "accelerate",
    ):
        try:
            out[pkg] = metadata.version(pkg)
        except metadata.PackageNotFoundError:
            continue
    return out


def now_ist() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def make_adapter(spec: ModelSpec) -> ModelAdapter:
    return HookAdapter(spec) if spec.adapter == "hook" else HFAdapter(spec)


def run_model(
    spec: ModelSpec,
    places: pd.DataFrame,
    template_key: str,
    *,
    pools: Sequence[str],
    layers: Sequence[int] | Literal["all"],
    out_root: Path,
    tiers: Sequence[str] | None = None,
    adapter: ModelAdapter | None = None,
    batch_size: int = 64,
    progress: Callable[[int, int], None] | None = None,
) -> Path:
    """Extract activations for the selected places; return the store directory.

    progress, if given, is called with (prompts done, total) after each batch.
    """
    rows = select_rows(places, pools, tiers)
    if adapter is None:
        adapter = make_adapter(spec)
    layer_list = list(range(adapter.n_layers + 1)) if layers == "all" else [int(i) for i in layers]
    out_dir = Path(out_root) / spec.key / template_key / "+".join(pools)
    prompts = [render(template_key, name) for name in rows["name"]]
    meta = {
        "model_key": spec.key,
        "repo_id": spec.repo_id,
        "revision": spec.revision,
        "quant": spec.quant,
        "prompt_key": template_key,
        "selection": {"pools": list(pools), "tiers": list(tiers) if tiers is not None else None},
        "n_layers": adapter.n_layers,
        "d_model": adapter.d_model,
        "versions": versions(),
        "time": now_ist(),
    }
    extract(
        adapter,
        prompts,
        rows["place_id"].to_numpy(),
        layer_list,
        out_dir,
        batch_size=batch_size,
        meta=meta,
        progress=progress,
    )
    return out_dir

"""The site bundle (plan Task 11): small static files that the page reads.

- ``places.json``: parallel arrays ``id, name, state, tier, lat, lon`` for the main set, sorted
  by name (case ignored).
- ``models.json``: one entry per model (prompt P1, block split) with its scorecard numbers (the
  gain with its interval), the spelling floor and the two centre guesses of design 7.7 on the
  same eval rows, the dev median per layer with the dev spelling floor beside it, the median
  and gain per tier (city, town, village) when the tiers table is given, and the model's note
  (a licence limit; empty when none).
- ``pred/<model>.bin`` and ``pred/spelling.bin``: little-endian float32, shape (n, 2), latitude
  then longitude, in the row order of ``places.json``, at the model's best dev layer. Dev places
  come from the dev table and eval places from the eval table: every dot is a held-out
  prediction. The spelling dots come from the better floor decoder on eval.
- ``states.json``: per state and model, ``n, median_km, floor_median_km, gain_km``; the numbers
  are null where by_state.csv leaves them empty (too few places).

``stage_dataset`` copies these files, the result tables and the dataset card into the folder that
goes to the Hugging Face dataset. It leaves out ``pred/<model>.bin`` of every model whose entry
carries a note (a licence limit, such as non-commercial use only); its summary numbers stay.
"""

from __future__ import annotations

import json
import math
import shutil
from collections.abc import Mapping
from pathlib import Path
from typing import Any, TypedDict

import numpy as np
import numpy.typing as npt
import pandas as pd

from manchitra.analysis import DECODERS
from manchitra.config import ModelSpec
from manchitra.floor import centre_guess_oof
from manchitra.geo import to_local_km
from manchitra.metrics import errors_km

PROMPT = "P1"
SPLIT = "block"
POOLS = ("dev", "eval")
MAX_PLACES_BYTES = 2 * 2**20
DATASET_TABLES = ("scorecard.csv", "by_state.csv", "layers.csv")
TIER_NUMBERS = ("median_km", "floor_median_km", "gain_km", "gain_ci_lo", "gain_ci_hi")


class BundleIndex(TypedDict):
    n_places: int
    models: list[str]


def _table(oof_dir: Path, key: str, pool: str, suffix: str = "") -> pd.DataFrame:
    return pd.read_parquet(oof_dir / f"{key}__{PROMPT}__{SPLIT}__{pool}{suffix}.parquet")


def _positions(order: pd.Index, frames: list[pd.DataFrame]) -> npt.NDArray[np.float32]:
    """Float32 (n, 2) latitude and longitude in the given place order, one row per place."""
    both = pd.concat(frames).set_index("place_id")[["pred_lat", "pred_lon"]]
    if not both.index.is_unique:
        raise ValueError("a place has two predictions")
    missing = order.difference(both.index)
    if len(missing):
        raise ValueError(f"no prediction for {len(missing)} places")
    return both.loc[order].to_numpy(dtype="<f4")


def _number(value: Any, digits: int = 6) -> float | None:
    """A JSON-safe number, and None for NaN. Six decimals, so the page's whole-km rounding gives
    the README's numbers: one decimal first turned 61.455 into 61.5 and then 62."""
    x = float(value)
    return None if math.isnan(x) else round(x, digits)


def _centre_medians(places: pd.DataFrame, floor_eval: pd.DataFrame) -> tuple[float, float]:
    """Median error of the two centre guesses on the eval rows, with the floor's folds."""
    rows = places.set_index("place_id").loc[floor_eval["place_id"]]
    y = np.column_stack(to_local_km(rows["lat"].to_numpy(float), rows["lon"].to_numpy(float)))
    fold = floor_eval["fold"].to_numpy(dtype=np.int64)
    india = centre_guess_oof(y, fold)
    state = centre_guess_oof(y, fold, state=rows["state"].to_numpy())
    return float(np.median(errors_km(india, y))), float(np.median(errors_km(state, y)))


def build_site_bundle(
    places: pd.DataFrame,
    oof_dir: Path,
    scorecard: pd.DataFrame,
    by_state: pd.DataFrame,
    layers: pd.DataFrame,
    *,
    models: Mapping[str, ModelSpec],
    out_dir: Path,
    tiers: pd.DataFrame | None = None,
) -> BundleIndex:
    """Write the bundle for every model with a P1, block-split scorecard row."""
    main = places.assign(_key=places["name"].str.lower())
    main = main.sort_values(["_key", "place_id"], kind="stable")
    order = pd.Index(main["place_id"])
    (out_dir / "pred").mkdir(parents=True, exist_ok=True)

    cols = {
        "id": main["place_id"].astype(int).tolist(),
        "name": main["name"].tolist(),
        "state": main["state"].tolist(),
        "tier": main["tier"].tolist(),
        "lat": main["lat"].round(4).tolist(),
        "lon": main["lon"].round(4).tolist(),
    }
    text = json.dumps(cols, separators=(",", ":"), ensure_ascii=False)
    if len(text.encode()) > MAX_PLACES_BYTES:
        raise ValueError(f"places.json is {len(text.encode()) / 2**20:.1f} MB, over 2 MB")
    (out_dir / "places.json").write_text(text, encoding="utf-8")

    card = scorecard[(scorecard["prompt"] == PROMPT) & (scorecard["split"] == SPLIT)]
    if card.empty:
        raise ValueError("the scorecard has no P1, block-split rows")
    first = str(card["model_key"].iloc[0])
    floor_eval = {d: _table(oof_dir, first, "eval", f"__floor-{d}") for d in DECODERS}
    decoder = min(DECODERS, key=lambda d: float(np.median(floor_eval[d]["err_km"])))
    floors = [_table(oof_dir, first, "dev", f"__floor-{decoder}"), floor_eval[decoder]]
    _positions(order, floors).tofile(out_dir / "pred" / "spelling.bin")
    centre, state_centre = _centre_medians(places, floor_eval[decoder])

    entries: list[dict[str, Any]] = []
    for row in card.to_dict("records"):
        key, layer = str(row["model_key"]), int(row["layer"])
        frames = [_table(oof_dir, key, pool) for pool in POOLS]
        pred = _positions(order, [f[f["layer"] == layer] for f in frames])
        pred.tofile(out_dir / "pred" / f"{key}.bin")
        curve = layers[(layers["model_key"] == key) & (layers["prompt"] == PROMPT)]
        spec = models[key]
        tier_rows = (
            []
            if tiers is None
            else tiers[
                (tiers["model_key"] == key)
                & (tiers["prompt"] == PROMPT)
                & (tiers["split"] == SPLIT)
            ].to_dict("records")
        )
        entries.append(
            {
                "key": key,
                "label": spec.repo_id.split("/")[-1],
                "family": spec.family,
                "params_b": spec.params_b,
                "quant": spec.quant,
                "note": spec.note,
                "best_layer": layer,
                **{k: _number(row[k]) for k in ("median_km", "ci_lo", "ci_hi")},
                "floor_median_km": _number(row["floor_median_km"]),
                **{k: _number(row[k]) for k in ("gain_km", "gain_ci_lo", "gain_ci_hi")},
                "centre_median_km": _number(centre),
                "state_centre_median_km": _number(state_centre),
                "layers": [_number(v) for v in curve.sort_values("layer")["median_km"]],
                "layers_floor_km": _number(curve["floor_median_km"].iloc[0])
                if len(curve)
                else None,
                "tiers": [
                    {
                        "tier": str(t["tier"]),
                        "n": int(t["n"]),
                        **{k: _number(t[k]) for k in TIER_NUMBERS},
                    }
                    for t in tier_rows
                ],
            }
        )
    (out_dir / "models.json").write_text(json.dumps(entries, indent=1), encoding="utf-8")

    states: dict[str, dict[str, dict[str, Any]]] = {}
    sel = by_state[(by_state["prompt"] == PROMPT) & (by_state["split"] == SPLIT)]
    for row in sel.to_dict("records"):
        states.setdefault(str(row["state"]), {})[str(row["model_key"])] = {
            "n": int(row["n"]),
            "median_km": _number(row["median_km"]),
            "floor_median_km": _number(row["floor_median_km"]),
            "gain_km": _number(row["gain_km"]),
        }
    (out_dir / "states.json").write_text(json.dumps(states, indent=1), encoding="utf-8")
    return BundleIndex(n_places=len(order), models=[e["key"] for e in entries])


def stage_dataset(data_dir: Path, tables_dir: Path, card: Path, out_dir: Path) -> list[str]:
    """Fill ``out_dir`` with the dataset's files; return the files left out for a licence note.

    ``out_dir`` must be missing or empty, so nothing from an earlier run slips in.
    """
    if out_dir.exists() and any(out_dir.iterdir()):
        raise ValueError(f"{out_dir} is not empty")
    entries = json.loads((data_dir / "models.json").read_text(encoding="utf-8"))
    files = ["places.json", "models.json", "states.json", "pred/spelling.bin"]
    left_out: list[str] = []
    for entry in entries:
        (left_out if entry.get("note") else files).append(f"pred/{entry['key']}.bin")
    (out_dir / "pred").mkdir(parents=True, exist_ok=True)
    for name in files:
        shutil.copyfile(data_dir / name, out_dir / name)
    for name in DATASET_TABLES:
        shutil.copyfile(tables_dir / name, out_dir / name)
    shutil.copyfile(card, out_dir / "README.md")
    return left_out

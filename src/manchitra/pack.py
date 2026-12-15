"""The analysis pack for the statistics chat (plan Task 10): one zip, under 50 MB.

It holds the main-set place table, every held-out (OOF) table, the csv files of Task 9 as the
handoff cuts it (scorecard, by_state, layers), ``runs.md`` and a README that describes every
column. Activations never go in. The OOF tables
are stored with float32 positions and errors (both to well under a metre) and zstd, so that
every model and side split fits; the full-precision tables stay in ``results/oof``.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pandas as pd

MAX_BYTES = 50 * 2**20
PACK_NAME = "manchitra-pack.zip"
PLACES_FILE = "places_main.parquet"
RUNS_FILE = "runs.md"
OOF_KEY = "oof/*.parquet"
CSV_FILES = ("scorecard.csv", "by_state.csv", "tiers.csv", "layers.csv")

_MODEL = "Short model name. runs.md gives its Hugging Face repository and revision."
_PROMPT = "P1: 'In India, there is a place called {name}'."
_SPLIT = "block: whole 0.5 degree cells held out (the headline); random: single places; "
_SPLIT += "state: whole states."
_FLOOR = "Median error of the spelling-only floor on the same rows and folds, km. Three "
_FLOOR += "decoders read the name: ridge and gradient boosting on character 1- to 4-grams, and "
_FLOOR += "nearest names "
_FLOOR += "(the median position of the 5 training names closest in character 1- to 5-grams, "
_FLOOR += "cosine). The floor is the decoder with the lowest median over all of the model's rows "
_FLOOR += "in the pool."
_STATE_FLOOR = "Median error of the spelling-only floor in this state, km: of the same three "
_STATE_FLOOR += "decoders on the same rows and folds, the one with the lowest median in the state "
_STATE_FLOOR += "(the decoder chosen over all of India can be weak in one state). Empty under 30 "
_STATE_FLOOR += "places."
_GAIN = "floor_median_km minus median_km. Positive means the model beats spelling."

NOTES: dict[str, str] = {
    PLACES_FILE: "The main set: GeoNames populated places in India whose name occurs once. One row "
    "per place.",
    OOF_KEY: "Held-out predictions, one row per place (and layer). "
    "`<model>__<prompt>__<split>__<pool>.parquet` is the probe: dev holds every layer, eval the "
    "best dev layer and its two neighbours. `<same>__floor-<ridge|gbt|knn>.parquet` is the "
    "spelling floor on the same rows and folds. `spelling-<ridge|gbt>__none__<split>.parquet` "
    "holds two decoders on the whole eval pool, kept for the gate reports. It is not the floor of "
    "any csv number. The boosting floor is seeded but varies a little between machines "
    "(floating-point order): the per-model tables were fitted on the GPU machine, the whole-pool "
    "one elsewhere. It is never the floor. Floats are stored as float32 here.",
    "scorecard.csv": "One row per model, prompt and split: eval places at the layer with the "
    "lowest median error on dev.",
    "by_state.csv": "Per state, the same rows as scorecard.csv. Numbers are empty under 30 places.",
    "tiers.csv": "Per tier (city, town, village), the same rows as scorecard.csv, with a paired "
    "interval of the gain.",
    "layers.csv": "Per layer, dev places, block split: how the error changes through the network.",
}

COLUMN_DOCS: dict[str, dict[str, str]] = {
    PLACES_FILE: {
        "place_id": "GeoNames ID. Joins the oof tables.",
        "name": "GeoNames ASCII name with spaces collapsed. Every prompt ends with it.",
        "lat": "Latitude, WGS84 degrees.",
        "lon": "Longitude, WGS84 degrees.",
        "state": "State or union territory, from the GeoNames admin1 codes. 'Unknown' where "
        "GeoNames gives none; the bootstrap treats those places as one group.",
        "state_code": "GeoNames admin1 code.",
        "district_code": "GeoNames admin2 code; empty where GeoNames has none.",
        "population": "GeoNames population; 0 where unknown.",
        "feature_code": "GeoNames feature code: PPL, PPLA, PPLA2, PPLA3, PPLA4, PPLC or PPLL.",
        "tier": "city (population 100,000 or more), town (5,000 to 99,999) or village (under "
        "5,000 or unknown).",
        "namesake_count": "Places in India with the same name, case ignored. Always 1 here.",
        "is_main": "True for every row: the main set.",
        "cell": "The 0.5 degree cell that holds the place. The block split holds out whole cells.",
        "pool": "dev (5,000 places, used only to choose the layer) or eval (every reported "
        "number).",
    },
    OOF_KEY: {
        "place_id": "GeoNames ID. Joins places_main.parquet.",
        "layer": "Hidden layer the probe read; 0 is the input embedding. -1 in floor tables.",
        "fold": "The fold (0 to 4) that held the place out when it was predicted.",
        "pred_lat": "Predicted latitude, degrees.",
        "pred_lon": "Predicted longitude, degrees.",
        "err_km": "Great-circle distance from the prediction to the true position, km.",
    },
    "scorecard.csv": {
        "model_key": _MODEL,
        "family": "indian (built by an Indian lab) or global.",
        "params_b": "Parameters, billions.",
        "quant": "Weights as loaded: 4bit, fp16 or bf16.",
        "prompt": _PROMPT,
        "split": _SPLIT,
        "layer": "The layer with the lowest median error on dev (block split).",
        "n": "Eval places.",
        "median_km": "Median error, km.",
        "ci_lo": "Lower end of the 95% percentile interval of median_km: 10,000 bootstrap "
        "draws, each taking as many whole states as there are, with replacement; seed 0.",
        "ci_hi": "Upper end of the 95% interval of median_km.",
        "within50": "Share of places (0 to 1) with an error of 50 km or less.",
        "within100": "Share of places (0 to 1) with an error of 100 km or less.",
        "within250": "Share of places (0 to 1) with an error of 250 km or less.",
        "floor_within50": "Spelling only: the highest share within 50 km of the three decoders on "
        "the same rows.",
        "floor_within100": "Spelling only: the highest share within 100 km of the three decoders.",
        "floor_within250": "Spelling only: the highest share within 250 km of the three decoders.",
        "floor_median_km": _FLOOR,
        "gain_km": _GAIN,
        "gain_ci_lo": "Lower end of the 95% interval of gain_km: the same draws over whole "
        "states, both medians taken in each draw.",
        "gain_ci_hi": "Upper end of the 95% interval of gain_km.",
        "rel_gain": "gain_km divided by floor_median_km.",
        "r2_x": "R² of the east-west position, km on a flat grid centred at 22°N, 79°E: x = "
        "radians(lon - 79) * 6371.0088 * cos(22°), y = radians(lat - 22) * 6371.0088.",
        "r2_y": "R² of the north-south position on the same grid.",
        "headroom_used": "(R² probe - R² floor) / (1 - R² floor), R² pooled over both coordinates. "
        "Here the floor is the spelling decoder with the highest R², not the one with the lowest "
        "median.",
    },
    "by_state.csv": {
        "model_key": _MODEL,
        "prompt": _PROMPT,
        "split": _SPLIT,
        "state": "State or union territory of the places.",
        "n": "Eval places in the state.",
        "median_km": "Median error, km; empty under 30 places.",
        "floor_median_km": _STATE_FLOOR,
        "gain_km": _GAIN + " Empty under 30 places.",
    },
    "tiers.csv": {
        "model_key": _MODEL,
        "prompt": _PROMPT,
        "split": _SPLIT,
        "tier": "city, town or village, as in places_main.parquet.",
        "n": "Eval places in the tier.",
        "median_km": "Median error, km.",
        "floor_median_km": _FLOOR,
        "gain_km": _GAIN,
        "gain_ci_lo": "Lower end of the 95% interval of gain_km: the scorecard's draws over whole "
        "states, on the tier's rows.",
        "gain_ci_hi": "Upper end of the 95% interval of gain_km.",
    },
    "layers.csv": {
        "model_key": _MODEL,
        "prompt": _PROMPT,
        "layer": "Hidden layer; 0 is the input embedding.",
        "n": "Dev places.",
        "median_km": "Median error on dev at this layer, km.",
        "floor_median_km": _FLOOR,
        "gain_km": _GAIN,
        "rel_gain": "gain_km divided by floor_median_km.",
        "is_best": "True for the layer used on eval: the lowest median_km.",
    },
}


def _doc_key(name: str) -> str:
    return OOF_KEY if name.startswith("oof/") else name


def _compact(oof: pd.DataFrame) -> bytes:
    """An OOF table as float32 positions and errors, small integer types and zstd."""
    small = oof.astype(
        {"layer": "int16", "fold": "int8", "pred_lat": "float32", "pred_lon": "float32"}
        | {"err_km": "float32"}
    )
    buf = io.BytesIO()
    small.to_parquet(buf, index=False, compression="zstd")
    return buf.getvalue()


def readme(tables: dict[str, pd.DataFrame]) -> str:
    """The pack's README: what each file holds and what every column means."""
    oof = [t for n, t in tables.items() if n.startswith("oof/")]
    lines = [
        "# manchitra analysis pack",
        "",
        "Where language models put Indian places: held-out predictions of ridge probes read from "
        "hidden states, beside a spelling-only floor on the same rows and folds.",
        "",
        "- Positions are WGS84 degrees. Errors are great-circle km.",
        "- Pools: dev chooses the layer; eval gives every reported number.",
        "- Splits: block (whole 0.5 degree cells held out; the headline), random, state.",
        "- Intervals: 95% percentile intervals from 10,000 bootstrap draws over whole states, "
        "seed 0.",
        "- Every number in the csv files comes from the oof tables and the place table.",
        "",
        "## Files",
        "",
        "| File | Rows | What it holds |",
        "|---|---|---|",
    ]
    for key, note in NOTES.items():
        if key == OOF_KEY:
            rows = f"{sum(len(t) for t in oof):,} in {len(oof)} files"
        else:
            rows = f"{len(tables[key]):,}"
        lines.append(f"| `{key}` | {rows} | {note.split('. ')[0].rstrip('.')}. |")
    lines.append(f"| `{RUNS_FILE}` | - | One row per GPU run: model, revision, GPU, minutes. |")
    for key, docs in COLUMN_DOCS.items():
        columns = dict.fromkeys(str(c) for n, t in tables.items() if _doc_key(n) == key for c in t)
        lines += ["", f"## {key}", "", NOTES[key], "", "| Column | Meaning |", "|---|---|"]
        lines += [f"| `{c}` | {docs[c]} |" for c in columns]
    return "\n".join(lines) + "\n"


def build_pack(results: Path, out: Path, *, max_bytes: int = MAX_BYTES) -> Path:
    """Write ``out/manchitra-pack.zip`` from the results folder.

    Refuses a missing file, a column the README cannot describe, and a zip over max_bytes.
    """
    oof_paths = sorted((results / "oof").glob("*.parquet"))
    wanted = [PLACES_FILE, RUNS_FILE, *CSV_FILES]
    missing = [f for f in wanted if not (results / f).is_file()]
    missing += [] if oof_paths else [OOF_KEY]
    if missing:
        raise FileNotFoundError(f"missing from {results}: {', '.join(missing)}")
    tables = {PLACES_FILE: pd.read_parquet(results / PLACES_FILE)}
    tables |= {f: pd.read_csv(results / f) for f in CSV_FILES}
    tables |= {f"oof/{p.name}": pd.read_parquet(p) for p in oof_paths}
    for name, table in tables.items():
        unknown = [c for c in table.columns if c not in COLUMN_DOCS[_doc_key(name)]]
        if unknown:
            raise ValueError(f"{name}: no description for column(s) {', '.join(unknown)}")
    out.mkdir(parents=True, exist_ok=True)
    path = out / PACK_NAME
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("README.md", readme(tables))
        for name in wanted:
            zf.write(results / name, name)
        for p in oof_paths:
            zf.writestr(f"oof/{p.name}", _compact(tables[f"oof/{p.name}"]))
    size = path.stat().st_size
    if size > max_bytes:
        path.unlink()
        raise ValueError(f"the pack is {size / 2**20:.1f} MB, over {max_bytes / 2**20:.0f} MB")
    return path

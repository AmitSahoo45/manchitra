"""Command line: manchitra places | floor | extract | probe | ..."""

from __future__ import annotations

import argparse
import json
import time
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from manchitra.floor import centre_guess_oof, fit_oof_floor
from manchitra.folds import fold_groups, make_folds
from manchitra.geo import to_local_km
from manchitra.metrics import errors_km, headroom_used, oof_frame, paired_gain, r2_2d, summarize
from manchitra.places import TOWN_MIN, build_places_with_town_rule, load_admin1, load_geonames
from manchitra.probe import fit_oof
from manchitra.types import Scores

TIERS = ("city", "town", "village")
METROS = ("Mumbai", "New Delhi", "Chennai", "Kolkata")
G1_MIN_REL_GAIN = 0.15


def _cmd_places(args: argparse.Namespace) -> int:
    raw = load_geonames(args.geonames)
    places, town_min = build_places_with_town_rule(raw, load_admin1(args.admin1), seed=args.seed)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    places.to_parquet(args.out, index=False)
    if args.main_out is not None:
        args.main_out.parent.mkdir(parents=True, exist_ok=True)
        main_set = places[places["pool"] != "none"].reset_index(drop=True)
        main_set.to_parquet(args.main_out, index=False)

    print(f"raw rows: {len(raw):,}   kept places: {len(places):,}   -> {args.out}")
    if town_min != TOWN_MIN:
        print(f"town threshold lowered from {TOWN_MIN:,} to {town_min:,} (under 1,500 main towns)")
    else:
        print(f"town threshold: {town_min:,}")
    counts = pd.crosstab(places["tier"], places["pool"], margins=True, margins_name="all")
    print("\nplaces by tier and pool:")
    print(counts.to_string())
    groups = (
        places[places["namesake_count"] > 1]
        .assign(key=places["name"].str.lower())
        .groupby("key")
        .size()
        .sort_values(ascending=False, kind="stable")
        .head(20)
    )
    print("\n20 largest namesake groups:")
    for key, size in groups.items():
        print(f"  {key}: {size}")
    return 0


def select_places(places: pd.DataFrame, pool: str, tiers: Sequence[str]) -> pd.DataFrame:
    """Rows of one pool and the given tiers, in place-table order."""
    rows = places[(places["pool"] == pool) & places["tier"].isin(list(tiers))]
    return rows.reset_index(drop=True)


def true_km(rows: pd.DataFrame) -> np.ndarray:
    x, y = to_local_km(rows["lat"].to_numpy(dtype=float), rows["lon"].to_numpy(dtype=float))
    return np.column_stack([x, y])


def _fmt_scores(s: Scores) -> str:
    return f"{s['median_km']:.0f} ({s['ci_lo']:.0f} to {s['ci_hi']:.0f})"


def _cmd_floor(args: argparse.Namespace) -> int:
    places = pd.read_parquet(args.places)
    tiers = [t for t in args.tiers.split(",") if t]
    rows = select_places(places, args.pool, tiers)
    y = true_km(rows)
    fold = make_folds(fold_groups(rows, args.split), args.split)
    groups = rows["cell"].to_numpy()
    args.out.mkdir(parents=True, exist_ok=True)

    lines = [
        f"# Spelling floor: {args.split} split, {args.pool} pool",
        "",
        f"{len(rows):,} places ({', '.join(tiers)}), 5 folds over {len(np.unique(groups)):,} "
        "blocks of 0.5 degrees. Median error in km with a 95% interval (bootstrap over blocks).",
        "",
        "| Decoder | All places | " + " | ".join(tiers) + " | within 100 km |",
        "|---" * (len(tiers) + 3) + "|",
    ]
    results: dict[str, Scores] = {}
    candidates: list[tuple[str, np.ndarray]] = []
    for decoder in ("ridge", "gbt"):
        res = fit_oof_floor(rows["name"].tolist(), y, fold, decoder=decoder)
        oof_frame(rows["place_id"].to_numpy(), -1, res, y).to_parquet(
            args.out / f"spelling-{decoder}__none__{args.split}.parquet", index=False
        )
        candidates.append((f"spelling, {decoder}", res.pred_km))
    candidates.append(("centre of India", centre_guess_oof(y, fold)))
    candidates.append(
        ("centre of state", centre_guess_oof(y, fold, state=rows["state"].to_numpy()))
    )
    for label, pred in candidates:
        s = summarize(pred, y, groups)
        results[label] = s
        err = errors_km(pred, y)
        per_tier = [
            f"{np.median(err[rows['tier'].to_numpy() == t]):.0f}"
            if (rows["tier"] == t).any()
            else "-"
            for t in tiers
        ]
        lines.append(
            f"| {label} | {_fmt_scores(s)} | " + " | ".join(per_tier) + f" | {s['within100']:.1%} |"
        )
    best = min(("spelling, ridge", "spelling, gbt"), key=lambda k: results[k]["median_km"])
    lines += [
        "",
        f"Floor (the better spelling decoder): {best}, median {results[best]['median_km']:.0f} km.",
    ]
    text = "\n".join(lines) + "\n"
    print(text)
    if args.report is not None:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(text, encoding="utf-8")
    return 0


def _parse_tiers(text: str | None) -> list[str] | None:
    if text is None or text in ("", "all"):
        return None
    return [t for t in text.split(",") if t]


def best_layer(curve_csv: Path) -> int:
    curve = pd.read_csv(curve_csv)
    return int(curve.loc[curve["is_best"], "layer"].item())


def _cmd_extract(args: argparse.Namespace) -> int:
    from manchitra.config import MODELS
    from manchitra.run import make_adapter, run_model

    spec = MODELS[args.model]
    places = pd.read_parquet(args.places)
    print(f"loading {spec.key} ({spec.repo_id}); a first run downloads the weights", flush=True)
    start = time.time()
    adapter = make_adapter(spec)
    loaded = time.time()
    print(f"loaded in {loaded - start:.0f} s: {adapter.n_layers} layers", flush=True)
    if args.layers_from is not None:
        b = best_layer(args.layers_from)
        layers: list[int] | str = [i for i in (b - 1, b, b + 1) if 0 <= i <= adapter.n_layers]
    elif args.layers == "all":
        layers = "all"
    else:
        layers = [int(i) for i in args.layers.split(",")]
    last_tenth = [-1]

    def report(done: int, total: int) -> None:  # one line per tenth of the work
        if 10 * done // total > last_tenth[0]:
            last_tenth[0] = 10 * done // total
            print(f"  {done:,} of {total:,} prompts, {time.time() - loaded:.0f} s", flush=True)

    out = run_model(
        spec,
        places,
        args.prompt,
        pools=args.pool.split(","),
        layers=layers,  # type: ignore[arg-type]
        out_root=args.out,
        tiers=_parse_tiers(args.tiers),
        adapter=adapter,
        batch_size=args.batch_size,
        progress=report,
    )
    end = time.time()
    print(f"{spec.key}: load {loaded - start:.0f} s, extract {end - loaded:.0f} s -> {out}")
    return 0


def _metro_line(rows: pd.DataFrame, err: np.ndarray) -> dict[str, float | None]:
    lower = rows["name"].str.lower().to_numpy()
    out: dict[str, float | None] = {}
    for metro in METROS:
        hit = np.flatnonzero(lower == metro.lower())
        out[metro] = float(err[hit[0]]) if len(hit) else None
    return out


def _cmd_probe(args: argparse.Namespace) -> int:
    from manchitra.run import select_rows, versions
    from manchitra.store import ActivationStore, aligned

    store = ActivationStore.open(args.acts)
    sel = store.manifest["selection"]
    places = pd.read_parquet(args.places)
    rows = select_rows(places, sel["pools"], sel["tiers"])
    aligned(store, rows)
    model, prompt = store.manifest["model_key"], store.manifest["prompt_key"]
    tag = f"{model}__{prompt}__{args.split}__{'+'.join(sel['pools'])}"
    y = true_km(rows)
    blocks = rows["cell"].to_numpy()
    fold = make_folds(fold_groups(rows, args.split), args.split)

    (args.out / "oof").mkdir(parents=True, exist_ok=True)
    (args.out / "layers").mkdir(parents=True, exist_ok=True)
    floor_err: dict[str, np.ndarray] = {}
    floor_r2: dict[str, float] = {}
    floor_alpha: dict[str, np.ndarray] = {}
    print(f"{tag}: fitting the spelling floors on {len(rows):,} places", flush=True)
    for decoder in ("ridge", "gbt"):
        res = fit_oof_floor(rows["name"].tolist(), y, fold, decoder=decoder)
        oof_frame(rows["place_id"].to_numpy(), -1, res, y).to_parquet(
            args.out / "oof" / f"{tag}__floor-{decoder}.parquet", index=False
        )
        floor_err[decoder] = errors_km(res.pred_km, y)
        floor_r2[decoder] = r2_2d(res.pred_km, y)
        floor_alpha[decoder] = res.alpha
    floor = min(floor_err, key=lambda k: float(np.median(floor_err[k])))
    centre = summarize(centre_guess_oof(y, fold), y, blocks)

    records: list[dict[str, Any]] = []
    frames: list[pd.DataFrame] = []
    preds: dict[int, np.ndarray] = {}
    n_layers = len(store.manifest["layers"])
    for i, layer in enumerate(store.manifest["layers"], start=1):
        X = np.asarray(store.layer(layer), dtype=np.float32)
        res = fit_oof(X, y, fold)
        preds[layer] = res.pred_km
        s = summarize(res.pred_km, y, blocks)
        print(f"fitted layer {layer} ({i} of {n_layers}): {s['median_km']:.0f} km", flush=True)
        err = errors_km(res.pred_km, y)
        g = paired_gain(err, floor_err[floor], blocks)
        records.append(
            {
                "layer": layer,
                **s,
                "floor_decoder": floor,
                "floor_median_km": float(np.median(floor_err[floor])),
                "gain_km": g["gain_km"],
                "gain_ci_lo": g["ci_lo"],
                "gain_ci_hi": g["ci_hi"],
                "rel_gain": g["rel_gain"],
                "headroom_used": headroom_used(r2_2d(res.pred_km, y), floor_r2[floor]),
                "alphas": ";".join(f"{a:g}" for a in res.alpha),  # ridge strength per fold
                "floor_alphas": ";".join(f"{a:g}" for a in floor_alpha[floor]),
            }
        )
        frames.append(oof_frame(rows["place_id"].to_numpy(), layer, res, y))
    curve = pd.DataFrame(records)
    if args.best_layer_from is not None:
        best = best_layer(args.best_layer_from)
        if best not in preds:
            raise ValueError(f"layer {best} chosen on dev is not in this store")
    else:
        best = int(min(records, key=lambda r: float(r["median_km"]))["layer"])
    curve["is_best"] = curve["layer"] == best
    curve.to_csv(args.out / "layers" / f"{tag}.csv", index=False)
    pd.concat(frames, ignore_index=True).to_parquet(
        args.out / "oof" / f"{tag}.parquet", index=False
    )

    print(f"{tag}: {len(rows):,} places, folds over {len(np.unique(blocks)):,} blocks")
    print(f"spelling floor ({floor}): {np.median(floor_err[floor]):.0f} km;"
          f" centre of India: {centre['median_km']:.0f} km")  # fmt: skip
    print("| layer | median km (95% CI) | spelling floor km | gain km (95% CI) | gain share |")
    print("|---|---|---|---|---|")
    for r in records:
        mark = " (chosen)" if r["layer"] == best else ""
        print(
            f"| {r['layer']}{mark} | {r['median_km']:.0f} ({r['ci_lo']:.0f} to {r['ci_hi']:.0f}) "
            f"| {r['floor_median_km']:.0f} | {r['gain_km']:.0f} "
            f"({r['gain_ci_lo']:.0f} to {r['gain_ci_hi']:.0f}) | {r['rel_gain']:.1%} |"
        )

    # Controls at the chosen layer (design 7.8).
    X = np.asarray(store.layer(best), dtype=np.float32)
    perm = np.random.default_rng(0).permutation(len(rows))
    shuffled = errors_km(fit_oof(X, y[perm], fold).pred_km, y[perm])
    metros = _metro_line(rows, errors_km(preds[best], y))
    print(f"shuffled positions, layer {best}: {np.median(shuffled):.0f} km"
          f" (centre of India {centre['median_km']:.0f} km)")  # fmt: skip
    print("four metros:", ", ".join(
        f"{k} {v:.0f} km" if v is not None else f"{k} not in these rows" for k, v in metros.items()
    ))  # fmt: skip

    if args.best_layer_from is not None:
        head = next(r for r in records if r["layer"] == best)
        gate = {
            "model_key": model,
            "prompt": prompt,
            "split": args.split,
            "pools": sel["pools"],
            "tiers": sel["tiers"],
            **head,
            "centre_median_km": centre["median_km"],
            "shuffled_median_km": float(np.median(shuffled)),
            "metros_km": metros,
            "g1_pass": bool(head["rel_gain"] >= G1_MIN_REL_GAIN and head["gain_ci_lo"] > 0),
            "versions": versions(),
        }
        (args.out / "gates").mkdir(parents=True, exist_ok=True)
        (args.out / "gates" / f"{tag}.json").write_text(
            json.dumps(gate, indent=1), encoding="utf-8"
        )
        verdict = "PASS" if gate["g1_pass"] else "FAIL"
        print(f"G1 check (gain share >= 15% and interval above 0): {verdict}")
    return 0


def _cmd_add_floor(args: argparse.Namespace) -> int:
    """A spelling floor beside every probe table, on the probe's own rows and folds."""
    places = pd.read_parquet(args.places).set_index("place_id")
    for path in sorted(args.oof.glob("*.parquet")):
        if len(path.stem.split("__")) != 4:  # floor tables carry a fifth part
            continue
        probe = pd.read_parquet(path, columns=["place_id", "layer", "fold"])
        probe = probe[probe["layer"] == probe["layer"].iloc[0]]
        rows = places.loc[probe["place_id"].to_numpy()].reset_index()
        y = true_km(rows)
        fold = probe["fold"].to_numpy(dtype=np.int64)
        res = fit_oof_floor(rows["name"].tolist(), y, fold, decoder=args.decoder)
        out = args.oof / f"{path.stem}__floor-{args.decoder}.parquet"
        oof_frame(rows["place_id"].to_numpy(), -1, res, y).to_parquet(out, index=False)
        print(f"{out.name}: median {float(np.median(errors_km(res.pred_km, y))):.0f} km")
    return 0


def _cmd_tables(args: argparse.Namespace) -> int:
    from manchitra.analysis import by_state, by_tier, layer_curves, scorecard
    from manchitra.config import MODELS

    places = pd.read_parquet(args.places)
    args.out.mkdir(parents=True, exist_ok=True)
    tables = {
        "scorecard": scorecard(args.oof, places, MODELS),
        "by_state": by_state(args.oof, places, MODELS),
        "tiers": by_tier(args.oof, places, MODELS),
        "layers": layer_curves(args.oof, places, MODELS),
    }
    for name, table in tables.items():
        table.to_csv(args.out / f"{name}.csv", index=False)
        print(f"{name}.csv: {len(table)} rows")
    return 0


def _cmd_bundle(args: argparse.Namespace) -> int:
    from manchitra.config import MODELS
    from manchitra.export import build_site_bundle

    tables = [pd.read_csv(args.tables / f"{n}.csv") for n in ("scorecard", "by_state", "layers")]
    tiers_csv = args.tables / "tiers.csv"
    tiers = pd.read_csv(tiers_csv) if tiers_csv.is_file() else None
    places = pd.read_parquet(args.places)
    idx = build_site_bundle(places, args.oof, *tables, models=MODELS, out_dir=args.out, tiers=tiers)
    print(f"{args.out}: {idx['n_places']:,} places; models: {', '.join(idx['models'])}")
    return 0


def _cmd_dataset(args: argparse.Namespace) -> int:
    from manchitra.export import stage_dataset

    left_out = stage_dataset(args.data, args.tables, args.card, args.out)
    note = f"; left out for a licence note: {', '.join(left_out)}" if left_out else ""
    print(f"{args.out}: dataset staged{note}")
    return 0


def _cmd_pack(args: argparse.Namespace) -> int:
    from manchitra.pack import build_pack

    path = build_pack(args.results, args.out)
    print(f"{path}: {path.stat().st_size / 2**20:.1f} MB")
    return 0


def _cmd_spotcheck(args: argparse.Namespace) -> int:
    from manchitra.places import spot_check

    table = spot_check(pd.read_parquet(args.places), n=args.n, seed=args.seed)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(args.out, index=False)
    print(f"{args.out}: {len(table)} places to check")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="manchitra")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("places", help="GeoNames -> place table")
    p.add_argument("--geonames", type=Path, required=True)
    p.add_argument("--admin1", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--main-out", type=Path, default=None, help="also write the main set alone")
    p.add_argument("--seed", type=int, default=0)
    p.set_defaults(func=_cmd_places)

    p = sub.add_parser("floor", help="spelling-only decoders and centre guesses")
    p.add_argument("--places", type=Path, required=True)
    p.add_argument("--split", choices=["block", "random", "state"], default="block")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--pool", default="eval")
    p.add_argument("--tiers", default=",".join(TIERS))
    p.add_argument("--report", type=Path, default=None, help="also write the table as markdown")
    p.set_defaults(func=_cmd_floor)

    p = sub.add_parser("extract", help="activations for one model (GPU)")
    p.add_argument("--model", required=True)
    p.add_argument("--places", type=Path, required=True)
    p.add_argument("--prompt", default="P1")
    p.add_argument("--pool", default="dev", help="comma list of pools")
    p.add_argument("--tiers", default="all", help="comma list, or all")
    p.add_argument("--layers", default="all", help="all, or a comma list")
    p.add_argument("--layers-from", type=Path, default=None, help="dev curve: best layer +-1")
    p.add_argument("--out", type=Path, default=Path("data/acts"))
    p.add_argument("--batch-size", type=int, default=64)
    p.set_defaults(func=_cmd_extract)

    p = sub.add_parser("probe", help="held-out probes per layer, beside the spelling floor")
    p.add_argument("--acts", type=Path, required=True)
    p.add_argument("--places", type=Path, required=True)
    p.add_argument("--split", choices=["block", "random", "state"], default="block")
    p.add_argument("--out", type=Path, default=Path("results"))
    p.add_argument("--best-layer-from", type=Path, default=None, help="dev curve CSV")
    p.set_defaults(func=_cmd_probe)

    p = sub.add_parser("add-floor", help="a spelling floor beside every probe table")
    p.add_argument("--oof", type=Path, default=Path("results/oof"))
    p.add_argument("--places", type=Path, default=Path("results/places_main.parquet"))
    p.add_argument("--decoder", choices=("ridge", "gbt", "knn"), default="knn")
    p.set_defaults(func=_cmd_add_floor)

    p = sub.add_parser("tables", help="scorecard, by_state and layers csv files")
    p.add_argument("--oof", type=Path, default=Path("results/oof"))
    p.add_argument("--places", type=Path, default=Path("results/places_main.parquet"))
    p.add_argument("--out", type=Path, default=Path("results"))
    p.set_defaults(func=_cmd_tables)

    p = sub.add_parser("bundle", help="the site's data files (places, models, states, dots)")
    p.add_argument("--oof", type=Path, default=Path("results/oof"))
    p.add_argument("--places", type=Path, default=Path("results/places_main.parquet"))
    p.add_argument("--tables", type=Path, default=Path("results"), help="folder of the csv files")
    p.add_argument("--out", type=Path, default=Path("site/public/data"))
    p.set_defaults(func=_cmd_bundle)

    p = sub.add_parser(
        "dataset", help="the Hugging Face dataset folder (no dots of a model with a licence note)"
    )
    p.add_argument("--data", type=Path, default=Path("site/public/data"))
    p.add_argument("--tables", type=Path, default=Path("results"), help="folder of the csv files")
    p.add_argument("--card", type=Path, default=Path("release/README.md"))
    p.add_argument("--out", type=Path, default=Path("release/dataset"))
    p.set_defaults(func=_cmd_dataset)

    p = sub.add_parser("pack", help="the analysis pack for the statistics chat (one zip)")
    p.add_argument("--results", type=Path, default=Path("results"))
    p.add_argument("--out", type=Path, default=Path("results/pack"))
    p.set_defaults(func=_cmd_pack)

    p = sub.add_parser("spotcheck", help="random main-set places for a person to check")
    p.add_argument("--places", type=Path, default=Path("results/places_main.parquet"))
    p.add_argument("--out", type=Path, default=Path("results/spot_check.csv"))
    p.add_argument("--n", type=int, default=20)
    p.add_argument("--seed", type=int, default=0)
    p.set_defaults(func=_cmd_spotcheck)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    code: int = args.func(args)
    return code


if __name__ == "__main__":
    raise SystemExit(main())

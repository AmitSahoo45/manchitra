"""Recheck finding F2 (gate G3) against the per-state spelling floor of by_state.csv.

Gain in a state: the lowest median error of the three spelling decoders in that state, minus the
model's median error there. Intervals: 2,000 draws over the 0.5 degree cells inside the state,
seed 0, with the floor chosen again in every draw. F2 holds for a model when its best state's
gain has an interval above 0 and the best gain minus 2 times the worst gain has an interval above
0 (best and worst by point gain). Checked over the states with 30 or more eval places, and again
over those with 10 or more cells.

    uv run python scripts/f2_recheck.py results/gates/G3-f2-recheck.csv
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import numpy.typing as npt
import pandas as pd

from manchitra.analysis import eval_at_layer
from manchitra.config import MODELS

OOF = Path("results/oof")
DRAWS = 2000
MIN_PLACES = 30
Floats = npt.NDArray[np.float64]


def state_gain(
    err: Floats, floors: list[Floats], cells: npt.NDArray[np.str_], rng: np.random.Generator
) -> tuple[float, Floats, int]:
    """Point gain, the bootstrap gains and the number of cells, for one state."""
    point = min(float(np.median(f)) for f in floors) - float(np.median(err))
    _, inv = np.unique(cells, return_inverse=True)
    groups = [np.flatnonzero(inv == i) for i in range(inv.max() + 1)]
    draws = np.empty(DRAWS)
    for b in range(DRAWS):
        idx = np.concatenate([groups[i] for i in rng.integers(0, len(groups), len(groups))])
        draws[b] = min(float(np.median(f[idx])) for f in floors) - float(np.median(err[idx]))
    return point, draws, len(groups)


def main(out: Path) -> None:
    places = pd.read_parquet("results/places_main.parquet")
    keys = [k for k in MODELS if (OOF / f"{k}__P1__block__eval.parquet").is_file()]
    rows, draws = [], {}
    for key in keys:
        ev = eval_at_layer(OOF, places, key, "P1", "block")
        state, cells = ev.rows["state"].to_numpy(), ev.rows["cell"].to_numpy()
        rng = np.random.default_rng(0)
        for name in sorted(set(state)):
            idx = np.flatnonzero(state == name)
            if len(idx) < MIN_PLACES:
                continue
            floors = [f[idx] for f in ev.floor_errs]
            point, d, n_cells = state_gain(ev.err[idx], floors, cells[idx], rng)
            draws[key, name] = d
            lo, hi = np.percentile(d, [2.5, 97.5])
            rows.append(dict(model_key=key, state=name, n=len(idx), cells=n_cells,
                             gain_km=point, gain_ci_lo=lo, gain_ci_hi=hi))  # fmt: skip
    table = pd.DataFrame(rows)
    table.round(1).to_csv(out, index=False)
    for key, g in table.groupby("model_key", sort=False):
        above, below = int((g.gain_ci_lo > 0).sum()), int((g.gain_ci_hi < 0).sum())
        print(f"{key}: above 0 {above}, includes 0 {len(g) - above - below}, below 0 {below}")
        for label, sub in (("all states", g), ("10+ cells", g[g.cells >= 10])):
            best, worst = sub.loc[sub.gain_km.idxmax()], sub.loc[sub.gain_km.idxmin()]
            diff = draws[key, best.state] - 2 * draws[key, worst.state]
            lo, hi = np.percentile(diff, [2.5, 97.5])
            verdict = "holds" if best.gain_ci_lo > 0 and lo > 0 else "fails"
            print(f"  {label}: best {best.state} {best.gain_km:+.0f} "
                  f"[{best.gain_ci_lo:+.0f}, {best.gain_ci_hi:+.0f}]; worst {worst.state} "
                  f"{worst.gain_km:+.0f} [{worst.gain_ci_lo:+.0f}, {worst.gain_ci_hi:+.0f}]; "
                  f"best - 2 x worst [{lo:+.0f}, {hi:+.0f}]: F2 {verdict}")  # fmt: skip


if __name__ == "__main__":
    main(Path(sys.argv[1]))

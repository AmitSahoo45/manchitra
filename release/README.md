---
license: cc-by-4.0
language:
  - en
pretty_name: India inside an AI's head (decoded place positions)
size_categories:
  - 10K<n<100K
tags:
  - interpretability
  - probing
  - geography
  - india
---

# India inside an AI's head: decoded place positions

For each of about 19,000 Indian places, the position that a small linear decoder reads from
inside each open language model, beside the real position and a spelling-only baseline.
The method and the code are in the project's repository README.

These are the files the project's site reads, plus the result tables. `manchitra dataset`
builds this folder and leaves out the per-place predictions of any model whose licence
forbids commercial use (see Licence).

## Files

| File | Contents |
|---|---|
| `places.json` | The places: parallel arrays `id` (GeoNames id), `name`, `state`, `tier` (city, town, village), `lat`, `lon` (4 decimals), sorted by name with case ignored. |
| `models.json` | One entry per model: `key`, `label`, `family` (indian or global), `params_b`, `quant`, `note` (a licence limit, empty when none), `best_layer`, eval scores (`median_km`, `ci_lo`, `ci_hi`), the spelling-only baseline on the same places (`floor_median_km`) and the gain over it (`gain_km`, with its interval `gain_ci_lo`, `gain_ci_hi`), two centre guesses (`centre_median_km`, `state_centre_median_km`), `layers`, the dev median error per layer, with `layers_floor_km`, spelling only on the same dev places, and `tiers`: median, spelling only and gain with its interval for cities, towns and villages. |
| `states.json` | Per state and model: `n`, `median_km`, `floor_median_km`, `gain_km`; null where a state has under 30 places. Here `floor_median_km` is the best spelling decoder in that state (see below). |
| `pred/<model>.bin` | Every model except `sarvam-1` (see Licence). Decoded positions: little-endian float32, shape (places, 2), latitude then longitude, in the row order of `places.json`, at the model's best dev layer. |
| `pred/spelling.bin` | The same for the spelling-only baseline. |
| `scorecard.csv`, `by_state.csv`, `layers.csv` | The result tables the JSON files are built from. |

The spelling-only baseline is the best of three decoders that see only the letters of the name,
trained on the same places and folds as the model's decoder: ridge and gradient boosting on
character 1- to 4-grams, and nearest names (the median position of the 5 training names closest
in character 1- to 5-grams). Which one counts as best depends on the column:

- `floor_median_km` in `models.json` and `scorecard.csv`: the lowest median over all eval places
  (nearest names). In `states.json` and `by_state.csv`: the lowest median in that state. In
  `layers.csv`: the lowest median on the dev places.
- `floor_within50`, `floor_within100`, `floor_within250` in `scorecard.csv`: the highest share of
  the three within that distance.
- `headroom_used` in `scorecard.csv`: measured against the decoder with the highest R².
- Intervals (`ci_lo`, `ci_hi`, `gain_ci_lo`, `gain_ci_hi`): 95% percentile intervals from 10,000
  draws of whole states, seed 0.

Every dot is a held-out prediction: a place is decoded by a decoder trained without its 0.5
degree cell. Places in the dev pool (5,000) were also used to choose the layer, so their dots are
slightly optimistic; every number in `models.json` and `states.json` comes from the eval pool.

## Reading a prediction file

```python
import json
import numpy as np

places = json.load(open("places.json"))
pred = np.fromfile("pred/qwen3-8b.bin", dtype="<f4").reshape(-1, 2)
i = places["name"].index("Bhubaneswar")
print(places["lat"][i], places["lon"][i], "real")
print(*pred[i], "decoded")
```

## Limits

- Positions come from GeoNames and can be wrong, mostly for villages.
- Names shared by two or more places are left out.
- One English prompt: "In India, there is a place called {name}".
- A decoded position is read from inside the model. It is not something the model says.

## Licence and credits

- This dataset: CC BY 4.0.
- Place names and positions: [GeoNames](https://www.geonames.org/), CC BY 4.0. The place set and
  its pools are derived from it.
- Models: listed with their licences in `release/LICENCES.md` of the repository. Per-place
  predictions of a model whose licence forbids commercial use are not in this dataset.
  `sarvam-1` (Sarvam AI Research License, research use only) appears here only as summary
  numbers: in `models.json`, whose `note` says so, and in `states.json` and the csv files.
- Built with Llama: Llama-3.1-8B is used under the
  [Llama 3.1 Community License](https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE),
  and Llama-3.2-3B under the
  [Llama 3.2 Community License](https://github.com/meta-llama/llama-models/blob/main/models/llama3_2/LICENSE).

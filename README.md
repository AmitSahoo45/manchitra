# India inside an AI's head

[![CI](https://github.com/AmitSahoo45/manchitra/actions/workflows/ci.yml/badge.svg)](https://github.com/AmitSahoo45/manchitra/actions/workflows/ci.yml)

Status: the numbers below are final for the seven models listed. An independent check of the statistics is in `results/findings/` (gate G3:
`results/gates/G3.md`).

Give an open language model the name of an Indian place and ask it nothing. Read the numbers
inside the model at that moment, train a small linear decoder that turns them into a position,
and compare with the real position, for thousands of places and several models.

Every accuracy number is reported beside a spelling-only baseline from the same test places,
because Indian place names often give away their region ("-pur", "-halli").

The site, https://manchitra-india.vercel.app, draws dots only: real positions and decoded
positions. It is not a map and shows no boundaries.

## Results

Median error over <!--places.eval-->13,802 held-out places of every size, with a 95% interval
from resampling whole states (10,000 draws). "Spelling only" decodes the position from the
letters of the name alone, trained on the same places and folds: the best of three such
decoders by median error on these places (nearest names, which also wins on the dev places).
Gain is spelling only minus the model: above zero, a linear readout of the model places them
better than the best of the three spelling decoders.

| Model | Built | Size | Layer | Median error | Spelling only | Gain |
|---|---|---|---|---|---|---|
| [Mistral-Small-3.1-24B-Base](https://huggingface.co/mistralai/Mistral-Small-3.1-24B-Base-2503) | global | 24B, 4-bit | <!--mistral-small-24b-base.layer-->31 | <!--mistral-small-24b-base.median_km-->429 km (<!--mistral-small-24b-base.ci_lo-->371 to <!--mistral-small-24b-base.ci_hi-->499) | <!--mistral-small-24b-base.floor_median_km-->490 km | <!--mistral-small-24b-base.gain_km-->61 km (<!--mistral-small-24b-base.gain_ci_lo-->27 to <!--mistral-small-24b-base.gain_ci_hi-->100) |
| [Llama-3.1-8B](https://huggingface.co/meta-llama/Llama-3.1-8B) | global | 8B, 4-bit | <!--llama31-8b.layer-->26 | <!--llama31-8b.median_km-->449 km (<!--llama31-8b.ci_lo-->385 to <!--llama31-8b.ci_hi-->528) | <!--llama31-8b.floor_median_km-->490 km | <!--llama31-8b.gain_km-->41 km (<!--llama31-8b.gain_ci_lo-->7 to <!--llama31-8b.gain_ci_hi-->77) |
| [sarvam-m](https://huggingface.co/sarvamai/sarvam-m) | Indian | 24B, 4-bit | <!--sarvam-m.layer-->28 | <!--sarvam-m.median_km-->473 km (<!--sarvam-m.ci_lo-->412 to <!--sarvam-m.ci_hi-->551) | <!--sarvam-m.floor_median_km-->490 km | <!--sarvam-m.gain_km-->17 km (<!--sarvam-m.gain_ci_lo-->-17 to <!--sarvam-m.gain_ci_hi-->54) |
| [Llama-3.2-3B](https://huggingface.co/meta-llama/Llama-3.2-3B) | global | 3.2B, bf16 | <!--llama32-3b.layer-->27 | <!--llama32-3b.median_km-->477 km (<!--llama32-3b.ci_lo-->410 to <!--llama32-3b.ci_hi-->562) | <!--llama32-3b.floor_median_km-->490 km | <!--llama32-3b.gain_km-->14 km (<!--llama32-3b.gain_ci_lo-->-21 to <!--llama32-3b.gain_ci_hi-->50) |
| [Qwen3-8B-Base](https://huggingface.co/Qwen/Qwen3-8B-Base) | global | 8B, 4-bit | <!--qwen3-8b.layer-->32 | <!--qwen3-8b.median_km-->502 km (<!--qwen3-8b.ci_lo-->435 to <!--qwen3-8b.ci_hi-->590) | <!--qwen3-8b.floor_median_km-->490 km | <!--qwen3-8b.gain_km-->-12 km (<!--qwen3-8b.gain_ci_lo-->-51 to <!--qwen3-8b.gain_ci_hi-->27) |
| [sarvam-1](https://huggingface.co/sarvamai/sarvam-1)\* | Indian | 2.5B, bf16 | <!--sarvam-1.layer-->24 | <!--sarvam-1.median_km-->537 km (<!--sarvam-1.ci_lo-->471 to <!--sarvam-1.ci_hi-->624) | <!--sarvam-1.floor_median_km-->490 km | <!--sarvam-1.gain_km-->-46 km (<!--sarvam-1.gain_ci_lo-->-93 to <!--sarvam-1.gain_ci_hi-->-2) |
| [Qwen3-1.7B-Base](https://huggingface.co/Qwen/Qwen3-1.7B-Base) | global | 1.7B, bf16 | <!--qwen3-1.7b.layer-->24 | <!--qwen3-1.7b.median_km-->544 km (<!--qwen3-1.7b.ci_lo-->473 to <!--qwen3-1.7b.ci_hi-->634) | <!--qwen3-1.7b.floor_median_km-->490 km | <!--qwen3-1.7b.gain_km-->-54 km (<!--qwen3-1.7b.gain_ci_lo-->-102 to <!--qwen3-1.7b.gain_ci_hi-->-5) |

\* Research use only (Sarvam AI Research License).

By size of place: gain over spelling only, km, with its 95% interval.

| | Cities | Towns | Villages |
|---|---|---|---|
| Places | <!--mistral-small-24b-base.city.n-->193 | <!--mistral-small-24b-base.town.n-->2,454 | <!--mistral-small-24b-base.village.n-->11,155 |
| Spelling only, median error | <!--mistral-small-24b-base.city.floor_median_km-->586 km | <!--mistral-small-24b-base.town.floor_median_km-->478 km | <!--mistral-small-24b-base.village.floor_median_km-->491 km |
| Mistral-Small-3.1-24B-Base | <!--mistral-small-24b-base.city.gain_km-->331 (<!--mistral-small-24b-base.city.gain_ci_lo-->273 to <!--mistral-small-24b-base.city.gain_ci_hi-->425) | <!--mistral-small-24b-base.town.gain_km-->184 (<!--mistral-small-24b-base.town.gain_ci_lo-->86 to <!--mistral-small-24b-base.town.gain_ci_hi-->290) | <!--mistral-small-24b-base.village.gain_km-->18 (<!--mistral-small-24b-base.village.gain_ci_lo-->-15 to <!--mistral-small-24b-base.village.gain_ci_hi-->61) |
| Llama-3.1-8B | <!--llama31-8b.city.gain_km-->331 (<!--llama31-8b.city.gain_ci_lo-->251 to <!--llama31-8b.city.gain_ci_hi-->435) | <!--llama31-8b.town.gain_km-->188 (<!--llama31-8b.town.gain_ci_lo-->99 to <!--llama31-8b.town.gain_ci_hi-->286) | <!--llama31-8b.village.gain_km-->-5 (<!--llama31-8b.village.gain_ci_lo-->-44 to <!--llama31-8b.village.gain_ci_hi-->35) |
| sarvam-m | <!--sarvam-m.city.gain_km-->256 (<!--sarvam-m.city.gain_ci_lo-->182 to <!--sarvam-m.city.gain_ci_hi-->348) | <!--sarvam-m.town.gain_km-->78 (<!--sarvam-m.town.gain_ci_lo-->4 to <!--sarvam-m.town.gain_ci_hi-->162) | <!--sarvam-m.village.gain_km-->-7 (<!--sarvam-m.village.gain_ci_lo-->-42 to <!--sarvam-m.village.gain_ci_hi-->32) |
| Llama-3.2-3B | <!--llama32-3b.city.gain_km-->336 (<!--llama32-3b.city.gain_ci_lo-->268 to <!--llama32-3b.city.gain_ci_hi-->429) | <!--llama32-3b.town.gain_km-->138 (<!--llama32-3b.town.gain_ci_lo-->49 to <!--llama32-3b.town.gain_ci_hi-->233) | <!--llama32-3b.village.gain_km-->-24 (<!--llama32-3b.village.gain_ci_lo-->-66 to <!--llama32-3b.village.gain_ci_hi-->16) |
| Qwen3-8B-Base | <!--qwen3-8b.city.gain_km-->306 (<!--qwen3-8b.city.gain_ci_lo-->238 to <!--qwen3-8b.city.gain_ci_hi-->400) | <!--qwen3-8b.town.gain_km-->76 (<!--qwen3-8b.town.gain_ci_lo-->5 to <!--qwen3-8b.town.gain_ci_hi-->152) | <!--qwen3-8b.village.gain_km-->-43 (<!--qwen3-8b.village.gain_ci_lo-->-84 to <!--qwen3-8b.village.gain_ci_hi-->1) |
| sarvam-1\* | <!--sarvam-1.city.gain_km-->199 (<!--sarvam-1.city.gain_ci_lo-->134 to <!--sarvam-1.city.gain_ci_hi-->312) | <!--sarvam-1.town.gain_km-->33 (<!--sarvam-1.town.gain_ci_lo-->-43 to <!--sarvam-1.town.gain_ci_hi-->103) | <!--sarvam-1.village.gain_km-->-72 (<!--sarvam-1.village.gain_ci_lo-->-120 to <!--sarvam-1.village.gain_ci_hi-->-24) |
| Qwen3-1.7B-Base | <!--qwen3-1.7b.city.gain_km-->201 (<!--qwen3-1.7b.city.gain_ci_lo-->145 to <!--qwen3-1.7b.city.gain_ci_hi-->283) | <!--qwen3-1.7b.town.gain_km-->-18 (<!--qwen3-1.7b.town.gain_ci_lo-->-83 to <!--qwen3-1.7b.town.gain_ci_hi-->43) | <!--qwen3-1.7b.village.gain_km-->-66 (<!--qwen3-1.7b.village.gain_ci_lo-->-118 to <!--qwen3-1.7b.village.gain_ci_hi-->-15) |

- Over all places, two models beat the spelling baseline with an interval above zero:
  Mistral-Small-3.1-24B-Base and Llama-3.1-8B. sarvam-m, Llama-3.2-3B and Qwen3-8B are level
  with it within their intervals, and the two smallest models, sarvam-1 and Qwen3-1.7B, do worse
  than spelling alone (sarvam-1 only just).
- sarvam-m was trained from Mistral-Small-3.1-24B-Base. On the same places it decodes worse
  than that base: <!--sarvam-m.median_km-->473 km against
  <!--mistral-small-24b-base.median_km-->429 km. sarvam-m is also tuned for chat and
  reasoning, so this does not show that its Indian training data is the cause.
- On cities every model beats spelling alone by a wide margin. On towns
  Mistral-Small-3.1-24B-Base, Llama-3.1-8B and Llama-3.2-3B do by a wide margin, and sarvam-m and
  Qwen3-8B by a narrow one: their intervals start just above zero. On villages, four in five of the places, no model
  clearly beats spelling: sarvam-1 and Qwen3-1.7B do worse, and Qwen3-8B's interval only just
  reaches zero.

Revisions: `mistralai/Mistral-Small-3.1-24B-Base-2503` at `ba6496e`, `meta-llama/Llama-3.1-8B` at
`d04e592`, `sarvamai/sarvam-m` at
`01534a5`, `Qwen/Qwen3-8B-Base` at `49e3418`, `sarvamai/sarvam-1` at `e960733`,
`Qwen/Qwen3-1.7B-Base` at `ea980cb`, `meta-llama/Llama-3.2-3B` at `13afe51`
(`src/manchitra/config.py`). `scripts/release_check.py` checks every number in this section
against `results/scorecard.csv` and `results/tiers.csv`.

## Method

1. Places: GeoNames India, populated places only. A name shared by two or more places is left
   out, so each name points to one place. Villages are sampled to at most 600 per state.
2. Pools: <!--places.dev-->5,000 places choose the layer (dev); <!--places.eval-->13,802 others
   give every reported number (eval).
3. Prompt: "In India, there is a place called {name}". The name is the last thing the model reads.
4. Read the hidden state at the last token: every layer on dev; on eval, the best dev layer and
   its two neighbours.
5. Decoder: ridge regression from the hidden state to a position on a flat km grid.
6. Held out by blocks: places fall in 0.5 degree cells, and cells in 5 folds. Each place is
   decoded by a decoder that never saw its cell.
7. Spelling-only baseline: the same places and folds, decoding the position from the letters of
   the name alone. Three decoders: ridge and gradient boosting on character 1- to 4-grams, and
   the median position of the five most similar names (character 1- to 5-grams). The one with
   the lowest median error on the same places counts: nearest names for every model, and it
   also wins on dev. The third was added after an independent review found it stronger
   (`results/review.md`).
8. Score: median error in km, with a 95% interval from a bootstrap over whole states (10,000
   draws), because the errors of nearby places move together. Gain is the baseline's median minus the model's
   median, with its own interval.
9. Models run at pinned revisions, in 4-bit or bf16 (`src/manchitra/config.py`).
10. Every seed is 0.

## Limits

- Spelling alone puts more places near the truth than any model: within 100 km,
  <!--mistral-small-24b-base.floor_within100-->10.8% of places against
  <!--mistral-small-24b-base.within100-->6.3% for Mistral-Small-3.1-24B-Base, the best model,
  and within 250 km <!--mistral-small-24b-base.floor_within250-->29.6% against
  <!--mistral-small-24b-base.within250-->27.0%. Its lower median comes from fewer large misses,
  not more close hits.
- GeoNames positions can be wrong, mostly for villages. `results/spot_check.csv` holds 20
  places drawn at random; each was checked against a second map and sits in the state its row
  names. That checks the state, not the exact position.
- Shared names are left out, so the numbers say nothing about names such as Rampur, which
  hundreds of places share.
- A spelling decoder trained on far more names (every GeoNames place outside the test cells)
  does better still (`results/review.md`). Part of what the models add may be spelling
  knowledge from their training.
- The village tier is mostly places with no population figure in GeoNames.
- One prompt, in English and Latin script.
- A linear decoder finds only what is linearly readable. A model may hold more.
- Larger models run in 4-bit, which may cost some accuracy. This was not tested.
- A decoded position is read from inside the model. The model does not say it.

## Related work

- W. Gurnee and M. Tegmark, "Language Models Represent Space and Time", ICLR 2024
  ([arXiv 2310.02207](https://arxiv.org/abs/2310.02207)): the method followed here.
- M. Neira, "Probing the Geographic World Model of Llama-3.1-8B", 3 Jul 2026
  ([blog](https://mateoneira.com/probing-geographic-world-model)): ridge probes on world cities,
  including structure within India at city level, and the effect of shared names.
- "Neuron Map of India" ([site](https://neuron-map-of-india.vercel.app/)): Indian places named
  in replies of steered models, drawn as dots.

What this project adds: towns and villages, a spelling-only baseline, held-out blocks instead of
held-out places, and Indian-built beside global models on the same places and folds.

## Reproduce

GeoNames changes daily. The place table used here is committed as `results/places_main.parquet`;
these steps rebuild one from a fresh download of `IN.zip` and `admin1CodesASCII.txt`
(<https://download.geonames.org/export/dump/>) placed in `data/raw/`.

```
uv sync
unzip data/raw/IN.zip -d data/raw
uv run manchitra places --geonames data/raw/IN.txt --admin1 data/raw/admin1CodesASCII.txt \
    --out data/places.parquet --main-out results/places_main.parquet
uv run manchitra floor --places results/places_main.parquet --out results/oof \
    --report results/gates/floor.md
```

Per model, on a GPU machine (`scripts/colab_task8.sh` runs these on Colab):

```
uv sync --extra gpu
uv run manchitra extract --model qwen3-8b --places results/places_main.parquet --pool dev
uv run manchitra probe --acts data/acts/qwen3-8b/P1/dev --places results/places_main.parquet
uv run manchitra extract --model qwen3-8b --places results/places_main.parquet --pool eval \
    --layers-from results/layers/qwen3-8b__P1__block__dev.csv
uv run manchitra probe --acts data/acts/qwen3-8b/P1/eval --places results/places_main.parquet \
    --best-layer-from results/layers/qwen3-8b__P1__block__dev.csv
```

Then the nearest-names floor (the GPU job writes only the ridge and boosting floors), the
tables, the site data and the site:

```
uv run manchitra add-floor
uv run manchitra tables
uv run manchitra bundle
cd site && npm ci && npm run build
```

The site's data files (`site/public/data`) are committed, and CI checks that `manchitra bundle`
reproduces them from the committed results. Vercel builds the site from `vercel.json`
(`site/`, output `site/dist`), so the host needs Node only.

The dataset folder for Hugging Face (it leaves out the per-place predictions of any model whose
licence forbids commercial use): `uv run manchitra dataset`.

## Credits

Place data: [GeoNames](https://www.geonames.org/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The main set and the splits are
derived from it.

Models: each model's licence, and what it asks, is in `release/LICENCES.md`. `sarvam-1` results are for
research use only (Sarvam AI Research License); its per-place predictions are not in the CC BY 4.0
dataset.

Built with Llama: Llama-3.1-8B is used under the
[Llama 3.1 Community License](https://github.com/meta-llama/llama-models/blob/main/models/llama3_1/LICENSE),
and Llama-3.2-3B under the
[Llama 3.2 Community License](https://github.com/meta-llama/llama-models/blob/main/models/llama3_2/LICENSE).

Code: MIT licence (see `LICENSE`).

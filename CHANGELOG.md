# Changelog

All notable changes to this project are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Project skeleton: package, guardrail script that bans map libraries from the site, CI.
- Geo maths: haversine distance, local km grid, 0.5 degree cells, 8-way directions.
- Place table from GeoNames India (`IN.zip` of 14 Dec 2026, SHA-256 `414b3e32…2aba`;
  `admin1CodesASCII.txt`, SHA-256 `2e4867f5…1ad3`). 660,068 raw rows; 547,132 kept places.
  Town threshold stays at 5,000 (3,351 main-set towns). Main set, committed as
  `results/places_main.parquet` (SHA-256 `29f7dd58…957b`):

  | Tier | dev | eval | Main set |
  |---|---:|---:|---:|
  | city | 68 | 193 | 261 |
  | town | 897 | 2,454 | 3,351 |
  | village | 4,035 | 11,155 | 15,190 |
  | all | 5,000 | 13,802 | 18,802 |

  Namesake rows outside the main set: 528,330. Largest groups: rampur 992, gopalpur 506,
  pudur 501, ramnagar 470, fatehpur 435.
- Folds (block, random, state), held-out ridge probe, scores and paired gain with a bootstrap
  over blocks.
- Spelling floor (character 1- to 4-grams; ridge and gradient boosting) and centre guesses.
  First real numbers, eval pool, block split (`results/gates/floor.md`): spelling alone
  539 km median error (ridge; 95% interval 525 to 560), centre of India 874 km, centre of
  the right state 132 km. A rerun with the widened ridge grid (15 Dec) gives identical
  predictions; Task 8 reports give their own floor beside each accuracy number.
- Gate reports: G0 novelty check, G1 pilot (qwen3-8b against the spelling floor), G2 sarvam-m
  in 4-bit on an L4 (`results/gates/`).
- `manchitra tables`: `scorecard.csv`, `by_state.csv` (every state; numbers from 30 places up) and
  `layers.csv` (median error per layer on dev).
- `manchitra pack`: the analysis pack, one zip under 50 MB whose README describes every column.
- `manchitra bundle`: the site's data files (`places.json`, `models.json`, `states.json`,
  `pred/<model>.bin`).
- Site: look-up box, dot view, model switcher with a spelling-only option, model and state
  tables, limits text; light and dark themes. CI tests and builds it; the guardrail keeps map
  libraries out.
- `scripts/release_check.py`: every marked number in the README must match the tables.
- `release/LICENCES.md`: the licence of each model and of the place data, and what each one asks.
- `manchitra spotcheck`: 20 random main-set places with links, for a check against a second source.
- Stronger spelling floor after an independent review (`results/review.md`): nearest names
  (character 1- to 5-grams, five neighbours, median position) joins ridge and boosting; the best
  of the three by median error counts, 490 km on eval (was 539). `manchitra add-floor` writes it
  beside each probe table after a GPU run. Headroom uses the decoder with the highest R².
- Intervals resample whole states with 10,000 draws (were 0.5 degree cells, 1,000 draws).
- `results/tiers.csv`: median error and gain with an interval for cities, towns and villages;
  `release_check` checks README numbers against it too.
- `results/scorecard.csv`: `floor_within50`, `floor_within100` and `floor_within250` put the
  best spelling decoder's share beside each hit rate. Spelling alone wins at every distance.
- `results/by_state.csv` and the site's state table: each state's gain is taken against the
  spelling decoder with the lowest median in that state. Nearest names, best over all of India,
  is weak in parts of the north-east, which inflated gains there (Arunachal Pradesh +416 km for
  Llama-3.1-8B against nearest names, +92 km against the best decoder in the state).
- The site's score table shows each gain with its 95% interval (`models.json` gains
  `gain_ci_lo` and `gain_ci_hi`).
- `scripts/f2_recheck.py`: finding F2 of gate G3 rechecked against the per-state floor
  (`results/gates/G3-f2-recheck.csv`); it holds for 5 of 7 models (rerun with Llama-3.2-3B).
- Llama-3.2-3B (bf16, L4, 15 Dec 14:03 to 14:59 IST): layer 27, 477 km median error against
  490 km for spelling only, gain 14 km (95%: -21 to 50), level with spelling. Seven models now.
- Site revamp: a prompt card that types a place name, lights the model's layers and gives the
  guess beside spelling only; dots that grow out of the middle of all places; gain charts for
  models and for cities, towns and villages; a layer chart; palette and type of its own (Anek
  Latin, SIL OFL 1.1). Three independent reviews. Every code fix has a test that failed first,
  except the CSS rule that hides the in-chart spelling label on phones.
- Hosting moves from GitHub Pages to Vercel: `vercel.json` builds the site from `site/` with
  Node alone. The site's data files (`site/public/data`, 2.3 MB) are committed, and a CI job
  checks that `manchitra tables` and `manchitra bundle` reproduce them and the tables from the
  committed results (numbers to within 1e-9, since the last digits of a float can differ from one
  CPU to another; everything else exactly), then runs the README number check. The Pages workflow
  is removed.

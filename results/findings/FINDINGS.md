# Findings: India inside an AI's head

Written 15 Dec 2026 (IST) in a Claude Science chat, from the analysis pack `manchitra-pack.zip`. Computed by Claude. Not yet reviewed by the owner. Pack sha256: `ae1142f4ada388654d9f734882ef17caad089c4dfe6b88d8973a350a08ef7350`.

**sarvam-1 results are for research use only (Sarvam AI Research License).** This applies to every sarvam-1 number, table row and figure mark in this file and in the csv files.

Every number below was read by code from the csv named under its section. `findings_trace.csv` lists each printed number with its file, row and column. Section 10 lists the pack files behind each csv.

Figures are dot plots and bar charts only. No outline and no plot of positions (rule R1).

## Answer

1. **The scorecard is right.** 80 of 80 cells of `scorecard.csv` match the OOF tables, intervals included. Largest gap in a km column: 0.00004 km (limit: 0.1 km). `by_state.csv` and `layers.csv` match too.
2. **sarvam-m is worse than its base.** Median error 473.3 km against 428.8 km for mistral-small-24b-base: +44.4 km, 95% interval [31.2, 59.9]. F1 holds.
3. **Only the largest model clearly beats spelling.** Gain over the spelling floor for mistral-small-24b-base: +61.5 km [23.2, 99.9]. For sarvam-m and qwen3-8b the interval includes 0. qwen3-1.7b and sarvam-1 (research use only) are worse than spelling.
4. **Size trend.** Median error falls 25.2 km per doubling of parameters [19.3, 32.6], across five models, sarvam-1 (research use only) among them. Size is mixed up with quantisation and lab, so read it as a pattern, not a law.
5. **Tier gap.** Every model beats spelling on cities (+199\* to +331 km). None does on villages (-72\* to +18 km). F4 holds.
6. **States.** Models add most where spelling alone is weakest, mainly in the east and north-east. Most models are worse than spelling in Delhi, Haryana, Kerala, Mizoram, Punjab, Rajasthan and Tamil Nadu. F2 holds.
7. **Layers.** Error falls 16% to 35% from layer 0 to the best layer. Only mistral-small-24b-base passes 30%, so F3 holds for one model. Most of that fall only reaches what spelling gives.
8. **Gate G3 passes.** F1, F2 and F4 hold. F3 holds for one model.
9. **Three things to fix before publishing** (section 8, which also lists smaller points). `headroom_used` is measured against the weakest floor on its own metric. The shares within 50, 100 and 250 km lose to spelling for every model. One spelling file in the pack does not match its twin.

\* sarvam-1: research use only (Sarvam AI Research License).

The Answer repeats numbers from the sections below. Their sources are named there.

## 1. Scorecard check

Recomputed from the OOF tables and the place table: best layer on dev, medians on eval, floor choice, gains, R², headroom and both intervals.

| Model | Parameters, B | Layer | Median error, km [95%] | Gain over spelling, km [95%] |
|---|---|---|---|---|
| qwen3-1.7b | 1.72 | 24 | 544.2 [472.5, 628.9] | -53.9 [-102.3, -4.2] |
| sarvam-1\* | 2.53 | 24 | 536.8 [469.9, 619.0] | -46.5 [-92.7, -0.4] |
| qwen3-8b | 8.19 | 32 | 502.3 [434.7, 585.0] | -12.0 [-50.3, +27.5] |
| sarvam-m | 23.57 | 28 | 473.3 [411.7, 545.9] | +17.0 [-20.2, +54.1] |
| mistral-small-24b-base | 24.00 | 31 | 428.8 [370.0, 495.4] | +61.5 [+23.2, +99.9] |

\* sarvam-1: research use only (Sarvam AI Research License).

- Eval places per model: 13,802. Spelling floor median: 490.3 km.
- `scorecard.csv`: 80 of 80 cells match. Largest gap: 0.000035 km in km columns, 2.5e-08 in share and ratio columns.
- `by_state.csv`: 185 rows, 170 with numbers, 0 rows where the count or the empty cells differ. Largest gap: 0.000072 km.
- `layers.csv`: 177 rows. Largest gap: 0.000050 km. Rows where the best layer differs: 0.
- Integrity: 42 OOF files, 1,401,664 rows, 0 duplicate rows, 0 unknown place ids. Stored `err_km` equals the great-circle distance from `pred_lat`, `pred_lon` to within 0.0005 km. No 0.5 degree cell is split across folds (most folds in one cell: 1). Model and floor tables share rows and folds.
- Floor choice on eval: nearest names 490.3 km, ridge 539.2 km, gradient boosting 618.5 km. The floor is nearest names, as in the scorecard.
- Intervals: the scorecard's draws are reproduced exactly (numpy `default_rng(0)`, states sorted by name, 37 states drawn with replacement per replicate).
- For scale: one fixed guess for every place gives 870.4 km. The centre of each place's true state gives 124.8 km.
- `family`, `params_b` and `quant` cannot be derived from the OOF tables. They are copied from `scorecard.csv`.

Source: `scorecard_recomputed.csv`, `scorecard_check.csv`, `key_numbers.csv` (sections checks, floor), `metrics_vs_floors.csv`.

## 2. sarvam-m against its base

Same 13,802 eval places, each model at its own best dev layer (sarvam-m 28, base 31), both loaded in 4-bit. Paired bootstrap over whole states, 10,000 draws. The first 1,000 draws are the scorecard's own.

| Check | sarvam-m minus base |
|---|---|
| Difference of median error | +44.4 km [31.2, 59.9] |
| Same, the scorecard's 1,000 draws only | [30.3, 59.9] |
| Share of the 10,000 draws at or below 0 | 0.0000 |
| Median of per-place differences | +24.1 km [18.6, 29.4] |
| Places where the base is closer | 55.7% [54.4, 56.9] |
| Any pair of the 3x3 eval layers | +42.7 to +46.9 km |
| Resampling 0.5 degree cells, not states | [36.7, 52.4] |
| Other seeds (2026, 77) | [31.6, 59.7], [31.5, 59.6] |
| States where the base has the lower median | 33 of 34 (sign test p = 4e-09) |
| Dev pool, 5,000 other places | +52.4 km [35.1, 66.6] |

- Reading: the decoder reads positions less well from sarvam-m than from the weights it started from. The result does not depend on the layer, the resampling unit, the seed or the pool.
- Limit: sarvam-m is chat-tuned and was read with a plain-text prompt, as designed. This measures what a linear decoder reads, not what the model can say.

Source: `key_numbers.csv` (section paired), `scorecard_recomputed.csv`.

## 3. Size trend

![Models by size](fig1_models.png)

Figure 1. Panel a: median error on eval with 95% intervals, models ordered by parameter count; dashed line: spelling floor. Panel b: gain over the spelling floor. Panel c: Indian-built model minus its comparison model. Squares: Indian-built. Intervals: bootstrap over whole states. sarvam-1: research use only (Sarvam AI Research License).

- Median error falls with size across all five models: 544.2, 536.8\*, 502.3, 473.3, 428.8 km, smallest to largest.
- Slope: -25.2 km per doubling of parameters [-32.6, -19.3]. Global models only: -29.5 km [-38.0, -21.9].
- Rank correlation of size and error: -1.00 (exact p = 0.017, models: 5).
- sarvam-1 (research use only) against qwen3-1.7b: -7.5 km [-18.2, 7.0]. No clear difference.
- Caution: five models from three labs, sarvam-1 (research use only) among them. The two small models ran in bf16 and the three large ones in 4-bit. Size, quantisation and lab cannot be separated. The intervals cover the choice of places only, not the choice of models.

\* sarvam-1: research use only (Sarvam AI Research License).

Source: `key_numbers.csv` (section size), `scorecard_recomputed.csv`.

## 4. States

![Gain over spelling by state](fig2_states.png)

Figure 2. Gain over the spelling floor by state with 95% intervals, for the 34 states with 30 or more eval places. Rows are ordered by the spelling floor's own median error (first panel). Filled marks: interval excludes 0. Dagger: fewer than 10 cells. 'Dadra & NH, Daman & Diu' is Dadra and Nagar Haveli and Daman and Diu. sarvam-1: research use only (Sarvam AI Research License).

| Model | Above 0 | Includes 0 | Below 0 | Best state, km [95%] | Worst state, km [95%] |
|---|---|---|---|---|---|
| qwen3-1.7b | 8 | 16 | 10 | Arunachal Pradesh: +361 [+48, +495] | Mizoram: -350 [-459, -134] |
| sarvam-1\* | 7 | 16 | 11 | Sikkim: +354 [+76, +440] | Mizoram: -381 [-510, -156] |
| qwen3-8b | 9 | 17 | 8 | Sikkim: +378 [+137, +487] | Mizoram: -223 [-342, -48] |
| sarvam-m | 9 | 20 | 5 | Arunachal Pradesh: +445 [+111, +594] | Dadra and Nagar Haveli and Daman and Diu: -146 [-232, +230] |
| mistral-small-24b-base | 16 | 17 | 1 | Tripura: +465 [+269, +677] | Dadra and Nagar Haveli and Daman and Diu: -139 [-338, +200] |

\* sarvam-1: research use only (Sarvam AI Research License).

- Above 0 in all five models: Bihar, Chhattisgarh, Odisha, Sikkim, Uttar Pradesh, West Bengal.
- Below 0 in three or more models: Delhi, Haryana, Kerala, Mizoram, Punjab, Rajasthan, Tamil Nadu.
- Blank spots for the best model, mistral-small-24b-base: 17 states whose interval includes 0, and 1 below 0 (Kerala).
- Gain follows the floor. Across states, the rank correlation between the floor's own error and the gain is 0.48 to 0.66. A large gain mostly means spelling was weak there, not that the model is close. Example: Andaman and Nicobar, floor 2,103 km, models still 1,928 to 2,016\* km off.
- The state order is stable. Split-half check on the 28 states with 10 or more cells: rank correlation between halves 0.63 to 0.71.
- Intervals resample 0.5 degree cells inside the state (2,000 draws). 6 states have fewer than 10 cells. Treat their intervals as rough.

Source: `by_state_intervals.csv`, `key_numbers.csv` (sections states, states-summary, checks).

## 5. Tier gap

![Gain over spelling by tier](fig3_tiers.png)

Figure 3. Gain over the spelling floor by tier with 95% intervals (bootstrap over whole states). Bars start at 0, where a model equals spelling. sarvam-1: research use only (Sarvam AI Research License).

| Model | City (193 places) | Town (2,454) | Village (11,155) |
|---|---|---|---|
| qwen3-1.7b | +201 [+144, +289] | -18 [-84, +42] | -66 [-118, -15] |
| sarvam-1\* | +199 [+134, +319] | +33 [-46, +103] | -72 [-120, -24] |
| qwen3-8b | +306 [+240, +404] | +76 [+2, +149] | -43 [-84, +1] |
| sarvam-m | +256 [+183, +351] | +78 [+1, +160] | -7 [-42, +32] |
| mistral-small-24b-base | +331 [+272, +429] | +184 [+85, +288] | +18 [-15, +61] |

Gain over spelling in km, with 95% interval. \* sarvam-1: research use only (Sarvam AI Research License).

- Cities: every model beats spelling, with its interval above 0. Villages: no model has an interval above 0, and qwen3-1.7b and sarvam-1 (research use only) are below 0.
- Towns and cities together, qwen3-8b: +96.8 km, which is 19.9% of the floor [5.0%, 29.5%]. This is the quantity gate G1 names (15% or more, interval above 0).
- The city set is small, so its intervals are wide. The floor is also weaker on cities (586.2 km) than on villages (491.0 km).

Source: `tier_gap.csv`.

## 6. Layer curves

![Median error by layer](fig4_layers.png)

Figure 4. Median error on the dev places by layer, one dot per layer. Marked dot: the lowest-error layer, used on eval. Dashed line: spelling floor on the same dev places and folds. sarvam-1: research use only (Sarvam AI Research License).

| Model | Layer 0, km | Best layer | Best, km | Fall [95%] | First layer below spelling | Share of the fall that only reaches spelling |
|---|---|---|---|---|---|---|
| qwen3-1.7b | 677.0 | 24 of 28 | 568.7 | 16.0% [8.8, 24.0] | never | 100% |
| sarvam-1\* | 716.9 | 24 of 28 | 544.4 | 24.1% [14.9, 32.5] | never | 100% |
| qwen3-8b | 688.3 | 32 of 36 | 516.3 | 25.0% [16.7, 33.9] | 22 | 89% |
| sarvam-m | 670.5 | 28 of 40 | 485.4 | 27.6% [19.2, 35.8] | 9 | 73% |
| mistral-small-24b-base | 670.1 | 31 of 40 | 433.0 | 35.4% [26.2, 43.8] | 8 | 57% |

\* sarvam-1: research use only (Sarvam AI Research License).

- These are dev numbers (5,000 places, probes trained on fewer places than on eval), so they are higher than the scorecard's.
- Dev spelling floor: 535.7 km. The two small models never get below it.
- Layer 0 is the embedding of the last token of the name only. The spelling floor sees the whole name. So a fall from layer 0 is not by itself evidence of geography.
- The best layer was chosen on these same dev places. The curves are flat near the best layer, so this matters little.

Source: `layers_recomputed.csv`, `key_numbers.csv` (sections layers, floor).

## 7. Findings F1 to F4 (design section 14)

| # | Finding | Verdict | Evidence |
|---|---|---|---|
| F1 | sarvam-m and its base differ, interval excludes 0 | Holds | +44.4 km [31.2, 59.9]. sarvam-m is worse. |
| F2 | Best and worst states differ by 2 times or more in gain, for at least two models | Holds for 4 of the five models | Best states gain, worst states lose (table in section 4). Without the states that have fewer than 10 cells: 3 of the five models. |
| F3 | Error falls by 30% or more from layer 0 to the best layer | Holds for 1 of the five models | mistral-small-24b-base: 35.4% [26.2, 43.8]; its interval reaches below 30%. The others: 16.0% to 27.6%. |
| F4 | Gain on cities is at least 2 times the gain on villages | Holds for all five models | Cities +199\* to +331 km, villages -72\* to +18 km. |

- How negative gains were handled. F2 and F4 compare gains as a ratio. In most cases the smaller gain is zero or negative, so a ratio has no meaning. I tested this instead: the larger gain minus 2 times the smaller gain is above 0 with its 95% interval, and the larger gain's own interval is above 0. For two positive gains this is the same condition.
- F3 uses the point estimate, as written in the design.
- Gate G3 needs one finding. It passes: F1, F2 and F4 hold.

\* sarvam-1: research use only (Sarvam AI Research License).

Source: `findings_check.csv`, `key_numbers.csv` (section layers), `tier_gap.csv`.

## 8. Problems found

1. **`headroom_used` is measured against the weakest floor on its own metric.** The scorecard uses one floor for everything: nearest names, chosen by median error. On pooled R² that floor is the weakest of the three: nearest names 0.305, gradient boosting 0.367, ridge 0.468. Fix: choose the floor per metric, or drop the column.

   | Model | `headroom_used` in the scorecard | Against the ridge floor [95%] |
   |---|---|---|
   | qwen3-1.7b | 20.4% | -4.0% [-7.1, -0.6] |
   | sarvam-1\* | 23.3% | -0.1% [-3.1, 3.2] |
   | qwen3-8b | 28.6% | 6.8% [2.7, 11.2] |
   | sarvam-m | 33.0% | 12.5% [8.5, 17.1] |
   | mistral-small-24b-base | 37.7% | 18.7% [14.2, 23.8] |

   \* sarvam-1: research use only (Sarvam AI Research License).

2. **Shares within 50, 100 and 250 km have no floor beside them (rule R3), and the floor wins all three for every model.** Within 100 km: floor 10.8%, best model 6.3%, difference -4.5 points [-6.1, -3.2]. Nearest names is often very close or far off; the probes are rarely very close. Fix: show the floor's shares beside the model's.
3. **One spelling file does not match its twin.** `oof/spelling-gbt__none__block.parquet` differs from the per-model `floor-gbt` eval table in 13,802 rows: median 622.6 km against 618.5 km. The ridge twin matches (rows that differ: 0). Gradient boosting is never the floor, so no reported number changes. The gradient-boosting fit is not repeatable; a seed is probably missing.
4. **No `spelling-knn__none__block.parquet` in the pack**, although nearest names is the floor.
5. **Metro control (design 7.8).** Errors for New Delhi, Mumbai, Chennai and Kolkata run from 178 to 663\* km across the five models. Per model, 0 to 2\* of the four are above 500 km, never all four, so the bug check passes. Still, the best model is 186 to 587 km off on these four. The decoder is blunt. Do not present a decoded dot as what a model 'thinks'. Delhi is not in the main set, so New Delhi stands in. New Delhi and Mumbai are dev places.
6. **Design 7.7 says intervals resample blocks; the pack resamples whole states.** That is the cautious choice. For qwen3-8b the interval of the median is [434.7, 585.0] km by states, [484.7, 521.7] km by cells and [493.9, 510.2] km by single places. Update the design text and the site's method note.
7. **'Unknown' counts as a state.** 17 eval places have no state in GeoNames. They form one of the 37 groups the bootstrap resamples.
8. **Release licence for sarvam-1 rows.** The licence file in the sarvam-1 repository on the Hugging Face Hub (`LICENSE.md`, read on 15 Dec 2026, https://hf.co/sarvamai/sarvam-1) is titled Sarvam AI Research License and limits the model and its outputs to non-commercial research use. Decision D9 releases data under CC BY, which allows commercial reuse. Whether decoder predictions count as outputs is unclear, and I am not a lawyer. Safest: keep sarvam-1 rows out of the CC BY set, or release them under a research-only note.

\* sarvam-1: research use only (Sarvam AI Research License).

Source: `metrics_vs_floors.csv`, `key_numbers.csv` (sections checks, floor, control, unit).

## 9. Limits

- Five models, one prompt, the block split only. The `random` and `state` splits are not in the pack.
- The controls that need activations (shuffled positions, residual probe: design 7.8) cannot be run from the pack. Not checked here.
- A linear decoder held out by block is a blunt reader. Low numbers bound what this decoder reads, not what a model holds.
- sarvam-m is chat-tuned. All models got the same plain-text prompt.
- Size, quantisation and lab are mixed (section 3).
- State intervals rest on few cells in some states. Best and worst states were picked after seeing the data. The split-half check supports the order, not each extreme.
- A bootstrap over a few dozen states can give slightly narrow percentile intervals. The sign test across states in section 2 does not depend on it.
- sarvam-1: research use only (Sarvam AI Research License).

## 10. Files

| File | Holds | Computed from (pack files) |
|---|---|---|
| `scorecard_recomputed.csv` | The scorecard recomputed, same columns | `oof/<model>__P1__block__dev.parquet` (layer), `oof/<model>__P1__block__eval.parquet`, `oof/<model>__P1__block__eval__floor-<knn,ridge,gbt>.parquet`, `places_main.parquet`; three metadata columns from `scorecard.csv` |
| `scorecard_check.csv` | Cell-by-cell comparison with `scorecard.csv` | `scorecard.csv`, `scorecard_recomputed.csv` |
| `key_numbers.csv` | Every other number, one row each, with method and inputs | Named per row in its `inputs` column |
| `metrics_vs_floors.csv` | Each metric beside each spelling floor | The eval probe and floor tables, `places_main.parquet` |
| `tier_gap.csv` | Gain by tier | The eval probe tables, the eval `floor-knn` table, `places_main.parquet` |
| `by_state_intervals.csv` | Gain by state with intervals | Same as `tier_gap.csv` |
| `layers_recomputed.csv` | Dev median error by layer | `oof/<model>__P1__block__dev.parquet`, `oof/<model>__P1__block__dev__floor-knn.parquet` |
| `findings_check.csv` | F1 to F4, one row per model | `key_numbers.csv`, `by_state_intervals.csv`, `layers_recomputed.csv`, `tier_gap.csv` |
| `findings_trace.csv` | Every number printed in this file: file, row, column | The csv files above |
| `fig1_models.png` to `fig4_layers.png` | Figures 1 to 4 | `scorecard_recomputed.csv`, `key_numbers.csv`, `by_state_intervals.csv`, `tier_gap.csv`, `layers_recomputed.csv` |

Settings, not results: 95% intervals from percentiles 2.5 and 97.5; 10,000 draws over whole states (seed 0; the first 1,000 are the scorecard's); 2,000 draws over cells inside a state; 200 split-half splits (seed 1); numbers shown for states with 30 or more eval places; a state with fewer than 10 cells is marked as rough; tolerance 0.1 km in km columns and 0.0001 in share and ratio columns.

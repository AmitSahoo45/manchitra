# Fresh review of the headline numbers (plan Task 14, Step 2)

15 Dec 2026, 09:10 IST. A new session with no build context (Opus) tried to explain each headline
number in README's Results section by spelling, leakage or a bug. It worked read-only on the code
and tables of build 64dc15a and recomputed every number from `results/oof`. Its report follows,
then the response.

## Report

### Verdicts

- Mistral-Small-24B row: the median holds; the intervals are too narrow (F2). The 110 km gain is
  in doubt: against stronger spelling decoders it is 45 to 77 km (F1).
- sarvam-m row: the median holds. The 66 km gain is in doubt: 0 to 33 km against stronger decoders.
- Qwen3-8B row: the median holds. The 37 km gain is in doubt: -29 to +4 km against stronger decoders.
- sarvam-1 and Qwen3-1.7B rows: hold (no gain). Against stronger decoders both are clearly worse.
- Spelling only, 539 km: holds as a number, but understates what the name gives away (F1).
- Bullet 1 (ranking): holds, and does not depend on the floor. sarvam-m beats Qwen3-8B by 29 km
  (paired interval 20 to 38).
- Bullet 2 (sarvam-m worse than its base): holds, 44 km (37 to 53).
- Bullet 3 (cities and towns vs villages): holds against the reported floor; the village clause
  fails against a stronger floor (F1).
- "Above zero, the model holds more about where a place is than its name gives away": in doubt (F1).

### F1. The floor is not the best spelling-only decoder

The reported floor is ridge on character 1 to 4-grams, trained on the eval names in the training
folds (`src/manchitra/floor.py`, `cli.py`). Stronger letters-only decoders, on the same eval rows,
folds and target, each setting chosen on dev or copied from the floor:

| Spelling decoder | Eval median |
|---|---|
| Reported floor: ridge, 1 to 4-grams, same names | 539 km |
| Nearest names: median position of the 5 nearest names (TF-IDF 1 to 5-grams, cosine), same names; best of 32 variants on dev | 490 km |
| Ridge, 1 to 4-grams, trained on about 420,000 GeoNames names outside the test cells and over 10 km from any test place | 506 km |
| The same with 1 to 5-grams and strength 0.3 | 474 km |

Gains against these three (490 / 506 / 474 km), with cell-bootstrap intervals: Mistral +61
(44 to 80) / +77 (61 to 94) / +45 (31 to 60); sarvam-m +17 (1 to 35) / +33 (17 to 48) / 0
(-12 to 13); Qwen3-8B -12 (-31 to 7) / +4 (-12 to 19) / -29 (-43 to -15); sarvam-1 -46 / -31 /
-63 and Qwen3-1.7B -54 / -38 / -71, all below zero. Against the 474 km floor, every model gains on
cities (+186 to +317 km) and all but Qwen3-1.7B on towns (+49 to +199 km); on villages (81% of eval)
no model gains. The probe had neither the extra names nor a nearest-names readout, so this shows
the gain is fragile, not that the models know nothing beyond spelling.

### F2. The intervals treat 0.5-degree cells as independent

Errors are correlated over regions (`metrics.py`, `analysis.py`). Resampling the 37 states instead
of the 1,161 cells widens the intervals: Mistral median 411-447 becomes 370-495 km; Qwen3-8B gain
26-50 becomes 12-72; sarvam-m gain 57-77 becomes 40-99. No sign changes against the reported floor.

### F3. Minor

- Fold seed: the same ridge floor gives 539 km at seed 0 and 546 to 548 km at seeds 1 to 5. Seed 0
  favours the floor, so the reported gains are, if anything, low.
- 11,081 of 11,155 eval "villages" have population 0 in GeoNames (no figure). Say "places with no
  population figure, mostly villages".

### Checked and found fine

Every scorecard number recomputed exactly; joins, latitude/longitude order and units; folds
identical for probe and floor, one fold per cell, no dev/eval overlap; the layer choice reproduces
on dev and is not the best layer on eval; scaler, TF-IDF, SVD and ridge strengths fitted inside the
training folds, every chosen strength inside its grid; near-duplicate places across folds (one
similar-name pair); right padding with causal attention; letter case and name length add almost
nothing for the floor.

## Response

- Re-checked independently: the nearest-names decoder (char_wb 1 to 5-grams, 5 neighbours,
  per-fold fit) gives 490.3 km on eval with the same folds (the planned floor: 539.2 km).
- F1, fixed: the owner chose on 15 Dec (09:28 IST) to adopt the stronger baseline. The floor is
  now the best of ridge, gradient boosting and nearest names on the same places and folds
  (`manchitra add-floor` writes the nearest-names tables). The floor trained on about 420,000
  names is not used, because the probe was trained on the same places as the floor; README's
  Limits now say a spelling decoder with far more names does better still.
- F2, fixed: intervals in the scorecard resample whole states instead of 0.5 degree cells.
- F3: the village tier is described in README's Limits as mostly places with no population
  figure. The fold seed stays 0 (seeds are fixed project-wide); seed 0 favours the floor.
- README wording: gain is now "a linear readout of the model places them better than the best
  spelling decoder tried", not "holds more than its name gives away". Bullets 1 and 3 follow the
  new numbers: over all places only Mistral-Small-3.1-24B-Base clearly beats spelling; on cities
  every model does; on villages none does.
- Later, 15 Dec: Llama-3.1-8B, run after this review, also clearly beats spelling over all
  places (449 km against 490 km, gain 41 km, 7 to 77). README bullet 1 now names both models.

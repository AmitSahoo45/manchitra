# Independent check of the results (plan Task 10)

`FINDINGS.md`, its csv files and the four figures were written on 15 Dec 2026 (IST) by Claude in
a separate statistics chat that the owner ran, from the analysis pack `manchitra-pack.zip`
(SHA-256 `ae1142f4…7350`). They are kept as delivered, with one change: line 3 named the owner
by first name and now says "the owner".

The pack it read holds the same places and spelling floor (nearest names, 490.3 km on eval) as
`results/`, and the probe tables of five models: Llama-3.1-8B and Llama-3.2-3B ran after the check. Its scorecard
took 1,000 draws for each interval; the current one takes 10,000, so intervals in section 1
differ from `results/scorecard.csv` by a few km. Every median and gain of the five models is the
same.

What changed after it, by item of its section 8:

1. `headroom_used` is measured against the spelling decoder with the highest R² (fixed in
   3210851, found by an earlier review too).
2. `results/scorecard.csv` puts the best spelling share beside each hit rate
   (`floor_within50`, `floor_within100`, `floor_within250`), and README's Limits says that
   spelling wins at every distance (c12a92b).
3. The boosting floor differs between the GPU machine and a local refit although both are
   seeded: floating-point order differs between machines. Boosting is never the floor.
4. No change: the nearest-names floor is in the per-model `floor-knn` tables; the pack README
   says why the whole-pool tables hold only ridge and boosting.
5. The site's key reads "Read from inside the AI", not "Where the AI puts it" (c12a92b).
6. The site's score table says that its ranges are 95% intervals from resampling whole states
   (c12a92b).
7. The pack README notes that 'Unknown' (17 eval places) is one of the 37 resampled groups.
8. sarvam-1's per-place predictions stay out of the CC BY dataset (`release/LICENCES.md`).

What no longer holds with seven models and the stricter state floor (15 Dec, after the check):

- Answer 3, section 3 and figure 1: Llama-3.1-8B, with 8 billion parameters, also clearly beats
  spelling: 449 km against 490 km, a gain of 41 km (7 to 77). "Only the largest model clearly
  beats spelling" describes the five models of the check.
- Answer 4 and section 3: error no longer falls in size order. Llama-3.1-8B (449 km) beats the
  24B sarvam-m (473 km). The rank correlation of size and error across seven models is -0.82
  (six models: -0.83; five models: -1.00). The slope per doubling was not recomputed.
- Answer 6, section 4, figure 2 and `by_state_intervals.csv` measure every state against nearest
  names, the decoder chosen over all of India, which is weak in parts of the north-east.
  `results/by_state.csv` now takes the spelling decoder with the lowest median in each state.
  Gains there shrink: Mistral-Small-3.1-24B-Base gains 135 km in Arunachal Pradesh, not 460 km.
  No state now has an interval above 0 for every model (the check found six). The largest gains
  are still mostly in the east and north-east (West Bengal, Tripura, Manipur, Assam). F2 still
  holds, for 5 of 7 models: `results/gates/G3.md`.

sarvam-1 numbers are for research use only (Sarvam AI Research License).

Gate G3: `results/gates/G3.md`.

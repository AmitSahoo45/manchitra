# ADR 0002: Headline is the gain over the spelling floor on the block split

Status: accepted, 14 Dec 2026; amended 15 Dec 2026.

## Context

Indian place names often give away their region ("-pur", "-halli"). Prior work finds that a
spelling-only decoder reaches R² 0.61 on world places, so a raw probe score can be explained by
spelling alone. Random splits also let neighbouring places help each other.

## Decision

The headline number is the median distance error in km beside the spelling floor, and the gain
(floor median minus model median) with a 95% interval from a bootstrap over blocks. Test places
are held out in 0.5 degree blocks (about 55 km), 5 folds, so no block sits on both sides; a place
near a block edge can still have a close neighbour in another fold.
The floor uses the same rows, folds and target as the probe; it is the better of a ridge and a
gradient-boosted decoder on character n-grams. Layers are chosen on the `dev` pool only; every
reported number uses the `eval` pool.

## Consequences

- Numbers are lower than a random split would give. That is the point: the claim must survive a
  critic who tries to explain it by spelling or leakage.
- Every accuracy number in the README, results and site is shown beside the floor.

## Amendment, 15 Dec 2026

After an independent review (`results/review.md`) and the owner's decision: the floor is the best
of three decoders on the same rows and folds, by median error (ridge and gradient boosting on
character n-grams, and nearest names, the median position of the five most similar names).
Headroom uses the decoder with the highest R² instead. Intervals resample whole states with
10,000 draws, not blocks, because the errors of nearby places move together.

The best of the three over all places is chosen by the eval median; nearest names also wins on
dev (535.7 km against 576.6 km for ridge and 640.3 km for boosting), so the choice does not
rest on the test places. Within one state the floor is the decoder with the lowest median in that
state, and each hit rate stands beside the highest share of the three at that distance: a
decoder that is best over all of India can be weak in one state or at one distance.

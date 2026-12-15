const FLOOR = 0.06;

/**
 * How much each layer knows about where places are, from 0.06 to 1, for the hero's layer bars:
 * 0.06 at or above the spelling-only error on the same places, 1 at `scaleBest`, the lowest error
 * of any layer of any model, so that every model's bars share one scale. Without it, 1 is the
 * model's own lowest error.
 */
export function layerStrength(
  layers: (number | null)[],
  spelling: number,
  scaleBest: number | null = null,
): number[] {
  const known = layers.filter((v): v is number => v !== null);
  const own = known.length ? Math.min(...known) : spelling;
  const best = scaleBest === null ? own : Math.min(own, scaleBest);
  const span = spelling - best;
  return layers.map((v) => {
    if (v === null || span <= 0) return FLOOR;
    const k = (spelling - v) / span;
    return Math.min(1, Math.max(FLOOR, FLOOR + (1 - FLOOR) * k));
  });
}

import type { ModelEntry, TierNumbers } from "../lib/data";

const tier = (t: TierNumbers["tier"], n: number, median: number, floor: number, lo: number, hi: number): TierNumbers => ({
  tier: t,
  n,
  median_km: median,
  floor_median_km: floor,
  gain_km: floor - median,
  gain_ci_lo: lo,
  gain_ci_hi: hi,
});

/** A model entry for tests: a clear win overall, every city tier a win, villages unclear. */
export function fakeModel(over: Partial<ModelEntry> = {}): ModelEntry {
  return {
    key: "m",
    label: "M-8B-Base",
    family: "global",
    params_b: 8,
    quant: "bf16",
    note: "",
    best_layer: 2,
    median_km: 449,
    ci_lo: 385,
    ci_hi: 528,
    floor_median_km: 490,
    gain_km: 41,
    gain_ci_lo: 7,
    gain_ci_hi: 77,
    centre_median_km: 874,
    state_centre_median_km: 132,
    layers: [680, 600, 457, 470],
    layers_floor_km: 535.7,
    tiers: [
      tier("city", 193, 255, 586, 251, 435),
      tier("town", 2454, 290, 478, 99, 286),
      tier("village", 11155, 496, 491, -44, 35),
    ],
    ...over,
  };
}

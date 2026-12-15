import type { ModelEntry } from "../../lib/data";
import { countWord, ofModels, verdict } from "../../lib/labels";

/**
 * What the layer curves show against spelling only on the dev places, counted from the data: a
 * heading that names those places, a first sentence for the lede about layer 0, and the same
 * kind of count (medians) on the places we score, beside the scorecard's clear-margin count. The
 * counts differ in places and in test, so the text names no single cause for the gap.
 */
export function layersText(models: ModelEntry[]): { heading: string; first: string; scored: string } {
  const curves = models.flatMap((m) => {
    const floor = m.layers_floor_km ?? null;
    const known = m.layers.filter((v): v is number => v !== null);
    return floor !== null && known.length > 1
      ? [{ first: m.layers[0] ?? null, best: Math.min(...known), floor }]
      : [];
  });
  const n = curves.length;
  const lower = models.filter((m) => m.gain_km !== null && m.gain_km > 0).length;
  const better = models.filter((m) => verdict(m.gain_ci_lo, m.gain_ci_hi) === "better").length;
  const scored = `On the places we score, ${ofModels(lower, models.length, "has", "have")} a lower median error than spelling only, and ${ofModels(
    better,
    models.length,
    "beats",
    "beat",
  )} it by a clear margin.`;
  if (!n) return { heading: "What each layer knows about where places are", first: "", scored };
  const firstWorse = curves.filter((c) => c.first !== null && c.first >= c.floor).length;
  const deeper = curves.filter((c) => c.best < c.floor).length;
  const of = (k: number) => `${countWord(k)} of ${countWord(n)}`;
  const heading =
    deeper === 0
      ? "No layer of any model beats a spelling-only guess"
      : `At ${n === 1 ? "its" : "their"} best layer, ${ofModels(deeper, n, "beats", "beat")} spelling only on the places that picked it`;
  const first =
    firstWorse === 0
      ? ""
      : firstWorse === n
        ? `At layer 0, where the name goes in, ${n === 1 ? "the model does" : "every model does"} worse than spelling only.`
        : `At layer 0, where the name goes in, ${of(firstWorse)} models do worse than spelling only.`;
  return { heading, first, scored };
}

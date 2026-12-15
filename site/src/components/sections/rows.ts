import type { ModelEntry, TierNumbers } from "../../lib/data";
import { interval, km, shortName, signedKm, sizeText } from "../../lib/labels";
import type { GainRow } from "../charts/GainRows";

export function modelSub(m: ModelEntry): string {
  const who = `${m.family === "indian" ? "Indian-built" : "Global"}, ${sizeText(m.params_b)}`;
  return m.note ? `${who}. ${m.note}` : who;
}

function tip(median: number | null, lo: number | null, hi: number | null, floor: number | null, gain: number | null, glo: number | null, ghi: number | null): string[] {
  return [
    `Median error ${km(median)}${lo !== null ? ` (${interval(lo, hi)})` : ""}`,
    `Spelling only ${km(floor)}`,
    `Gain ${signedKm(gain)} (${interval(glo, ghi)})`,
  ];
}

export function modelRow(m: ModelEntry): GainRow {
  return {
    key: m.key,
    label: shortName(m.label),
    sub: modelSub(m),
    value: m.gain_km,
    lo: m.gain_ci_lo,
    hi: m.gain_ci_hi,
    aside: `${km(m.median_km)} vs ${km(m.floor_median_km)}`,
    tip: tip(m.median_km, m.ci_lo, m.ci_hi, m.floor_median_km, m.gain_km, m.gain_ci_lo, m.gain_ci_hi),
  };
}

export function tierRow(m: ModelEntry, t: TierNumbers): GainRow {
  return {
    key: m.key,
    label: shortName(m.label),
    value: t.gain_km,
    lo: t.gain_ci_lo,
    hi: t.gain_ci_hi,
    aside: `${km(t.median_km)} vs ${km(t.floor_median_km)}`,
    tip: tip(t.median_km, null, null, t.floor_median_km, t.gain_km, t.gain_ci_lo, t.gain_ci_hi),
  };
}

/** Models by gain, best first; models without a gain last. */
export function byGain(models: ModelEntry[]): ModelEntry[] {
  return [...models].sort((a, b) => (b.gain_km ?? -Infinity) - (a.gain_km ?? -Infinity));
}

// The story under the opening: which lights the sky shows on each screen, and the few sentences
// that depend on the numbers. Tested without a page.
import type { ModelEntry } from "./data";
import { capitalise, ofModels, shortName, tierPlural, verdict } from "./labels";

export type Step = "opening" | "model" | "spelling" | "city" | "village" | "layers" | "size" | "lanes" | "end";

/** One story screen's edges, in window pixels. */
export interface ScreenEdge {
  step: Step;
  top: number;
  bottom: number;
}

/** The screen across a line `y` pixels down the window: top at or above it, bottom below it. */
export function stepAt(screens: ScreenEdge[], y: number): Step | null {
  for (const s of screens) if (s.top <= y && y < s.bottom) return s.step;
  return null;
}

export interface SkyMode {
  /** Whose positions the lights take: the chosen model's, or spelling only's. */
  use: "model" | "spelling";
  /** One kind of place drawn bright and the rest faint; null for all bright. */
  emphasis: "city" | "village" | null;
  /** Fade the sky back while a chart has the screen. */
  dim: boolean;
  /** Draw the picked town's trail (the opening only). */
  marks: boolean;
}

export function skyMode(step: Step): SkyMode {
  return {
    use: step === "spelling" ? "spelling" : "model",
    emphasis: step === "city" || step === "village" ? step : null,
    dim: step === "layers" || step === "size" || step === "end",
    marks: step === "opening",
  };
}

/** 1 for each place of `tier`, 0 for the rest. */
export function tierMask(tiers: string[], tier: string): Uint8Array {
  return Uint8Array.from(tiers, (t) => (t === tier ? 1 : 0));
}

function ranks(v: number[]): number[] {
  const order = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(v.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}

/** Spearman's rank correlation: Pearson's correlation of the ranks, ties given their mean rank. */
export function spearman(xs: number[], ys: number[]): number {
  const rx = ranks(xs);
  const ry = ranks(ys);
  const n = xs.length;
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (rx[i] - mx) * (ry[i] - my);
    sxx += (rx[i] - mx) ** 2;
    syy += (ry[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

/** The size screen's heading: a tendency only when size and error ranks fall together clearly. */
export function sizeHeading(rho: number): string {
  return rho <= -0.5 ? "Bigger models tend to get closer" : "Size alone does not decide how close a model gets";
}

/** The first screen's heading, by the gain's 95% interval (rule R3), not by the medians alone. */
export function duelHeading(m: ModelEntry): string {
  const name = shortName(m.label);
  const v = verdict(m.gain_ci_lo, m.gain_ci_hi);
  if (v === "better") return `${name} beats a guess from the spelling alone`;
  if (v === "worse") return `${name} does worse than a guess from the spelling alone`;
  return `${name} does about as well as a guess from the spelling alone`;
}

export interface TierCount {
  n: number;
  better: number;
  worse: number;
}

/** How many models have numbers for `tier`, and how many of them clearly beat or trail the spelling there. */
export function tierCount(models: ModelEntry[], tier: string): TierCount {
  let n = 0;
  let better = 0;
  let worse = 0;
  for (const m of models) {
    const t = m.tiers?.find((x) => x.tier === tier);
    if (!t) continue;
    n++;
    const v = verdict(t.gain_ci_lo, t.gain_ci_hi);
    if (v === "better") better++;
    if (v === "worse") worse++;
  }
  return { n, better, worse };
}

/** "All seven models beat the spelling on cities": clear wins only, by each model's interval. */
export function tierHeading(models: ModelEntry[], tier: string): string {
  const { n, better } = tierCount(models, tier);
  return `${capitalise(ofModels(better, n, "beats", "beat"))} the spelling on ${tierPlural(tier).toLowerCase()}`;
}

/** The last screen's heading: clear wins over the spelling, by each model's interval. */
export function scoreHeading(models: ModelEntry[]): string {
  const better = models.filter((m) => verdict(m.gain_ci_lo, m.gain_ci_hi) === "better").length;
  return `${capitalise(ofModels(better, models.length, "beats", "beat"))} a guess from the spelling alone`;
}

/** The places a model is scored on: every tier's count added up; 0 when it has no tiers. */
export function heldOut(m: ModelEntry): number {
  return (m.tiers ?? []).reduce((a, t) => a + t.n, 0);
}

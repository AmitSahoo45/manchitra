// Small helpers for the SVG charts: a linear scale and round tick values. No chart library.

export type Scale = (v: number) => number;

/** Maps [d0, d1] onto [r0, r1] linearly; either range may run backwards (SVG y grows down). */
export function linear([d0, d1]: [number, number], [r0, r1]: [number, number]): Scale {
  const k = (r1 - r0) / (d1 - d0 || 1);
  return (v) => r0 + (v - d0) * k;
}

/** Ticks at 1, 2 or 5 times a power of ten, about `count` of them, inside [lo, hi]. */
export function niceTicks(lo: number, hi: number, count: number): number[] {
  const raw = (hi - lo) / Math.max(count, 1);
  if (!(raw > 0)) return [lo];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  const step = (r < Math.SQRT2 ? 1 : r < Math.sqrt(10) ? 2 : r < Math.sqrt(50) ? 5 : 10) * mag;
  const ticks: number[] = [];
  for (let i = Math.ceil(lo / step); i <= Math.floor(hi / step); i++) ticks.push(i * step);
  return ticks;
}

/**
 * A domain for a gain chart, on multiples of 25 km (50 km past a 300 km span), with a little room
 * past the values and zero (the spelling-only line) always inside.
 */
export function chartDomain(values: number[], symmetric: boolean): [number, number] {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  if (symmetric) {
    const m = Math.max(-lo, hi) * 1.1;
    const step = 2 * m > 300 ? 50 : 25;
    const edge = Math.max(step, Math.ceil(m / step) * step);
    return [-edge, edge];
  }
  const pad = (hi - lo) * 0.08;
  const step = hi - lo > 300 ? 50 : 25;
  return [Math.min(0, Math.floor((lo - pad) / step) * step), Math.max(0, Math.ceil((hi + pad) / step) * step)];
}

/** "start" or "end" for a label within 3% of a chart's edge, so it is set inside, not centred. */
export function edgeOf(pct: number): "start" | "end" | undefined {
  if (pct <= 3) return "start";
  if (pct >= 97) return "end";
  return undefined;
}

// The lights at rest. Each place adds a soft Gaussian halo to a field of light; the field is then
// shown through a colour ramp, so where places crowd together the light builds towards white, as
// the lights of a city do in a photograph taken at night from orbit. Tested without a canvas.
import { packRgba } from "./stamp";

export interface Kernel {
  side: number;
  mask: Float32Array;
}

/** A Gaussian of standard deviation `sigma` pixels, cut at three sigma; 1 at the centre. */
export function gaussKernel(sigma: number): Kernel {
  const r = Math.max(1, Math.ceil(3 * sigma));
  const side = 2 * r + 1;
  const mask = new Float32Array(side * side);
  const s2 = 2 * sigma * sigma;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const dx = i - r;
      const dy = j - r;
      mask[j * side + i] = Math.exp(-(dx * dx + dy * dy) / s2);
    }
  }
  return { side, mask };
}

/**
 * Adds the kernel, times `weight`, centred on each of the first `count` points (pixel coordinates
 * of the field). Points off the field, or not numbers, add nothing; kernels clip at the edge.
 */
export function accumulate(
  field: Float32Array,
  width: number,
  height: number,
  xs: Float32Array,
  ys: Float32Array,
  kernel: Kernel,
  weight = 1,
  count = xs.length,
): void {
  const { side, mask } = kernel;
  const r = (side - 1) / 2;
  for (let i = 0; i < count; i++) {
    const x = xs[i];
    const y = ys[i];
    if (!(x > -r - 1 && x < width + r && y > -r - 1 && y < height + r)) continue;
    const x0 = Math.round(x) - r;
    const y0 = Math.round(y) - r;
    for (let dy = 0; dy < side; dy++) {
      const yy = y0 + dy;
      if (yy < 0 || yy >= height) continue;
      const row = yy * width;
      const mrow = dy * side;
      for (let dx = 0; dx < side; dx++) {
        const xx = x0 + dx;
        if (xx < 0 || xx >= width) continue;
        field[row + xx] += mask[mrow + dx] * weight;
      }
    }
  }
}

/** The value below which a share `q` of the field's lit pixels (those above zero) fall. */
export function quantile(field: Float32Array, q: number): number {
  let max = 0;
  let lit = 0;
  for (let p = 0; p < field.length; p++) {
    const v = field[p];
    if (v > 0) {
      lit++;
      if (v > max) max = v;
    }
  }
  if (lit === 0) return 0;
  const bins = 4096;
  const hist = new Uint32Array(bins);
  const scale = (bins - 1) / max;
  for (let p = 0; p < field.length; p++) {
    const v = field[p];
    if (v > 0) hist[Math.floor(v * scale)]++;
  }
  const target = q * lit;
  let acc = 0;
  for (let b = 0; b < bins; b++) {
    acc += hist[b];
    if (acc >= target) return Math.min(max, (b + 0.5) / scale);
  }
  return max;
}

/** The exposure at which a field value `v` shows at `level` (0 to 1) of the ramp. */
export function exposureFor(v: number, level: number): number {
  return v > 0 ? -Math.log(1 - level) / v : 1;
}

export interface Stop {
  at: number;
  rgb: [number, number, number];
  a: number;
}

/** A 256-entry table of packed RGBA running through colour stops at levels 0 to 1. */
export function ramp(stops: Stop[]): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1].at) k++;
    const s0 = stops[k];
    const s1 = stops[Math.min(k + 1, stops.length - 1)];
    const u = s1.at > s0.at ? Math.min(1, Math.max(0, (t - s0.at) / (s1.at - s0.at))) : 1;
    const mix = (a: number, b: number) => Math.round(a + (b - a) * u);
    table[i] = packRgba(
      mix(s0.rgb[0], s1.rgb[0]),
      mix(s0.rgb[1], s1.rgb[1]),
      mix(s0.rgb[2], s1.rgb[2]),
      Math.round((s0.a + (s1.a - s0.a) * u) * 255),
    );
  }
  return table;
}

/** Each field value as a ramp colour, at level 1 - exp(-exposure * value); dark pixels stay clear. */
export function toneMap(field: Float32Array, exposure: number, table: Uint32Array, out: Uint32Array): void {
  for (let p = 0; p < field.length; p++) {
    const v = field[p];
    if (v <= 0) {
      out[p] = 0;
      continue;
    }
    const t = 1 - Math.exp(-exposure * v);
    out[p] = table[Math.min(255, Math.round(t * 255))];
  }
}

function clamp(lo: number, hi: number, v: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * How large each light is drawn, in CSS pixels, for `n` places fitted into `area` square CSS
 * pixels: the core's radius (so cores cover about a sixteenth of the area) and the halo's sigma. On
 * a phone the same places crowd into a fifth of the room, so each light is drawn smaller.
 */
export function lightSizes(n: number, area: number): { core: number; sigma: number } {
  const spacing = Math.sqrt(area / Math.max(1, n));
  return {
    core: clamp(0.5, 1.3, Math.sqrt(0.06 / Math.PI) * spacing),
    sigma: clamp(1.1, 3.2, 0.45 * spacing),
  };
}

/**
 * How much brighter (halo weight) and larger (core radius) the lit places are drawn when only
 * `bright` of `n` places are lit, as on the cities screen: the exposure stays the one set by all
 * real places, so without this a few lights would barely show. No change when all or none are lit.
 */
export function emphasisBoost(n: number, bright: number): { halo: number; core: number } {
  if (bright <= 0 || bright >= n) return { halo: 1, core: 1 };
  const halo = Math.min(6, Math.max(1, Math.sqrt(n / bright)));
  const core = Math.min(2.2, Math.max(1, 0.9 * Math.sqrt(halo)));
  return { halo, core };
}

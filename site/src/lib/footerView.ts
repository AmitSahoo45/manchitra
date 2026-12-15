// The footer's closing scene: every place's real position, seen as India tipped back toward the
// north, so the far places run up into the night at the top of the page. Dots only (rule R1): a
// perspective of the same latitudes and longitudes the sky draws flat, with no outline of any kind.
import { accumulate, gaussKernel, type Kernel, ramp, toneMap } from "./light";

export interface ViewPoint {
  x: number;
  y: number;
  /** Side of the place's light, in CSS pixels: larger when nearer. */
  size: number;
  /** 0 to 1: fainter when further away. */
  alpha: number;
  /** 0 at the far north to 1 at the southern tip. */
  near: number;
}

const LON0 = 82;
const COS = Math.cos((22 * Math.PI) / 180);
const LAT0 = 4;
const DEPTH = 14;
const NEAR = 6.75 - LAT0 + DEPTH; // the southern tip: the last of the islands, at 6.75 degrees north
const FAR = 35.5 - LAT0 + DEPTH; // the far north
const LOW = 0.94; // where the southern tip sits, as a share of the height
const HIGH = 0.22; // where the far north sits
const K = (LOW - HIGH) / (1 / NEAR - 1 / FAR);
const HORIZON = LOW - K / NEAR;
// The widest the scene runs, as X / depth: the islands to the west, and the islands to the south-east,
// which sit nearest and so furthest out. Every place falls inside (tested against the data).
const WEST = -0.46;
const EAST = 0.66;

/** One place in the scene, on a canvas `w` by `h` CSS pixels. */
export function tippedView(lat: number, lon: number, w: number, h: number): ViewPoint {
  const z = lat - LAT0 + DEPTH;
  const f = Math.min((0.92 * w) / (EAST - WEST), 3.4 * h);
  const cx = w / 2 - (f * (WEST + EAST)) / 2;
  const y = (HORIZON + K / z) * h;
  const t = Math.min(1, Math.max(0, (y / h - HIGH) / (LOW - HIGH)));
  const scale = Math.min(1.2, Math.max(0.7, h / 420));
  return {
    x: cx + ((lon - LON0) * COS * f) / z,
    y,
    size: ((1.9 * NEAR) / z) * scale,
    alpha: 0.3 + 0.6 * t,
    near: t,
  };
}

export interface Layer {
  width: number;
  height: number;
  /** Packed RGBA (lib/stamp.ts packRgba), row by row: the bytes of ImageData. */
  pixels: Uint32Array<ArrayBuffer>;
}

/** How many depths the places are drawn at, each with its own light size and brightness. */
const BANDS = 8;
/** The glow is added up at a quarter of the page's resolution, blurred by this many CSS pixels. */
const GLOW_SCALE = 4;
const GLOW_SIGMA = 4;

function massOf(k: Kernel): number {
  let m = 0;
  for (let i = 0; i < k.mask.length; i++) m += k.mask[i];
  return m;
}

/**
 * The scene as two layers of pixels, made without a canvas: the lights, at the screen's own
 * resolution (`dpr` device pixels per CSS pixel), and a glow at a quarter of the page's, to be
 * scaled up under them. Each place adds a small Gaussian of light, as much light as a square of
 * its size, larger and brighter the nearer it is. The light adds up in floating point and is
 * rounded once, through a ramp from clear through `rgb` toward white, so crowded places shine
 * the way a city does at night and no channel is lost to 8-bit sums. No canvas filter is used.
 */
export function paintScene(
  lat: ArrayLike<number>,
  lon: ArrayLike<number>,
  w: number,
  h: number,
  dpr: number,
  rgb: [number, number, number],
): { glow: Layer; lights: Layer } {
  const n = lat.length;
  const lw = Math.max(1, Math.round(w * dpr));
  const lh = Math.max(1, Math.round(h * dpr));
  const gw = Math.max(1, Math.ceil(w / GLOW_SCALE));
  const gh = Math.max(1, Math.ceil(h / GLOW_SCALE));
  // Lights add up, so the more places per pixel (a phone), the fainter each one is drawn.
  const crowd = (w * h) / Math.max(1, n) / 34;
  const coreAlpha = 0.62 * Math.min(1, crowd ** 0.6);
  const glowAlpha = 0.055 * Math.min(1.2, crowd);
  // The places, sorted into depth bands, with each band's mean light size and brightness.
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const band = new Uint8Array(n);
  const count = new Uint32Array(BANDS);
  const side = new Float64Array(BANDS);
  const bright = new Float64Array(BANDS);
  for (let i = 0; i < n; i++) {
    const v = tippedView(lat[i], lon[i], w, h);
    const b = Math.min(BANDS - 1, Math.floor(v.near * BANDS));
    px[i] = v.x;
    py[i] = v.y;
    band[i] = b;
    count[b]++;
    side[b] += v.size;
    bright[b] += v.alpha;
  }
  const start = new Uint32Array(BANDS + 1);
  for (let b = 0; b < BANDS; b++) start[b + 1] = start[b] + count[b];
  const next = start.slice(0, BANDS);
  const lx = new Float32Array(n);
  const ly = new Float32Array(n);
  const gx = new Float32Array(n);
  const gy = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = next[band[i]]++;
    lx[j] = px[i] * dpr;
    ly[j] = py[i] * dpr;
    gx[j] = px[i] / GLOW_SCALE;
    gy[j] = py[i] / GLOW_SCALE;
  }
  const lightField = new Float32Array(lw * lh);
  const glowField = new Float32Array(gw * gh);
  const glowKernel = gaussKernel(GLOW_SIGMA / GLOW_SCALE);
  const glowMass = massOf(glowKernel);
  for (let b = 0; b < BANDS; b++) {
    const c = count[b];
    if (!c) continue;
    const s = (side[b] / c) * dpr;
    const a = bright[b] / c;
    const kernel = gaussKernel(0.4 * s);
    const from = start[b];
    accumulate(lightField, lw, lh, lx.subarray(from), ly.subarray(from), kernel, (coreAlpha * a * s * s) / massOf(kernel), c);
    // As much glow as a square of 1.5 by 1.5 glow pixels.
    accumulate(glowField, gw, gh, gx.subarray(from), gy.subarray(from), glowKernel, (glowAlpha * a * 2.25) / glowMass, c);
  }
  const white = (f: number) => rgb.map((v) => Math.round(v + (255 - v) * f)) as [number, number, number];
  const table = ramp([
    { at: 0, rgb, a: 0 },
    { at: 0.5, rgb, a: 0.5 },
    { at: 0.85, rgb: white(0.4), a: 0.85 },
    { at: 1, rgb: white(0.75), a: 1 },
  ]);
  const lights: Layer = { width: lw, height: lh, pixels: new Uint32Array(lw * lh) };
  const glow: Layer = { width: gw, height: gh, pixels: new Uint32Array(gw * gh) };
  toneMap(lightField, 1, table, lights.pixels);
  toneMap(glowField, 1, table, glow.pixels);
  return { glow, lights };
}

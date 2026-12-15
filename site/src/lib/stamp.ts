// Frames of moving dots drawn straight into a pixel buffer. A canvas path of 18,000 small shapes
// costs tens of milliseconds a frame on a slow phone; copying the rings and writing each dot's
// few pixels costs about one. Frames at rest are still drawn as circles on the canvas.

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/** One pixel of ImageData as a 32-bit word, in the byte order of this machine. */
export function packRgba(r: number, g: number, b: number, a: number): number {
  return LITTLE_ENDIAN
    ? ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
    : ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

/**
 * The side, in device pixels, of a dot drawn as a square in motion: the square of the disc's
 * area (side = r times the square root of pi), so the cloud keeps its colour weight at rest.
 */
export function squareSide(r: number, dpr: number): number {
  return Math.max(2, Math.round(Math.sqrt(Math.PI) * r * dpr));
}

function alphaOf(word: number): number {
  return LITTLE_ENDIAN ? word >>> 24 : word & 0xff;
}

/**
 * The colour of a dot drawn at `alpha` over a ring pixel, for each alpha of the ring (0 to 255).
 * The rings are one colour, so their alpha is all that varies under a dot.
 */
export function overTable(
  ring: [number, number, number],
  dot: [number, number, number],
  alpha: number,
): Uint32Array {
  const table = new Uint32Array(256);
  for (let a = 0; a < 256; a++) {
    const da = a / 255;
    const outA = alpha + da * (1 - alpha);
    const mix = (s: number, d: number) => Math.round((s * alpha + d * da * (1 - alpha)) / outA);
    table[a] = packRgba(
      mix(dot[0], ring[0]),
      mix(dot[1], ring[1]),
      mix(dot[2], ring[2]),
      Math.round(outA * 255),
    );
  }
  return table;
}

export interface StampView {
  /** The buffer's size in device pixels. */
  width: number;
  height: number;
  dpr: number;
  /** The side of each dot's square, in device pixels. */
  side: number;
  /** Dots outside lo to hi (CSS pixels, both axes) are left out, as on the canvas. */
  lo: number;
  hi: number;
}

/**
 * One frame: the rings (`base`), then every dot as a small square whose pixels take the dot
 * colour over the ring below (`over`, by the ring's alpha). `pos` holds (latitude, longitude)
 * pairs; x = ax * lon + bx and y = ay * lat + by in CSS pixels. A covered pixel's colour comes
 * from the ring pixel alone, so it is the same however many dots cover it, as in one filled path.
 */
export function stampDots(
  out: Uint32Array,
  base: Uint32Array,
  pos: Float32Array,
  k: { ax: number; bx: number; ay: number; by: number },
  v: StampView,
  over: Uint32Array,
): void {
  out.set(base);
  stampInto(out, base, pos, k, v, over);
}

/**
 * stampDots without first copying the base into `out`: a second set of dots (the opening's newest
 * lights, larger and brighter) drawn on the same frame. `over` is still looked up by the base's
 * alpha, so a pixel's colour does not depend on how many dots cover it.
 */
export function stampInto(
  out: Uint32Array,
  base: Uint32Array,
  pos: Float32Array,
  k: { ax: number; bx: number; ay: number; by: number },
  v: StampView,
  over: Uint32Array,
): void {
  const n = pos.length >> 1;
  const half = v.side / 2;
  for (let i = 0; i < n; i++) {
    const x = k.ax * pos[2 * i + 1] + k.bx;
    const y = k.ay * pos[2 * i] + k.by;
    if (x < v.lo || x > v.hi || y < v.lo || y > v.hi) continue;
    const x0 = Math.round(x * v.dpr - half);
    const y0 = Math.round(y * v.dpr - half);
    for (let dy = 0; dy < v.side; dy++) {
      const yy = y0 + dy;
      if (yy < 0 || yy >= v.height) continue;
      for (let dx = 0; dx < v.side; dx++) {
        const xx = x0 + dx;
        if (xx < 0 || xx >= v.width) continue;
        const p = yy * v.width + xx;
        out[p] = over[alphaOf(base[p])];
      }
    }
  }
}

/**
 * A disc of radius `rad` device pixels as coverage from 0 to 1 per pixel of a side x side box,
 * from 8 x 8 samples a pixel: the anti-aliased circle a canvas would draw, computed once.
 */
export function discMask(rad: number): { side: number; mask: Float32Array } {
  const side = Math.ceil(2 * rad) + 1;
  const c = side / 2;
  const mask = new Float32Array(side * side);
  const S = 8;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      let inside = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const dx = i + (sx + 0.5) / S - c;
          const dy = j + (sy + 0.5) / S - c;
          if (dx * dx + dy * dy <= rad * rad) inside++;
        }
      }
      mask[j * side + i] = inside / (S * S);
    }
  }
  return { side, mask };
}

/**
 * Every dot as a disc of coverage (0 to 255) in `cov`, keeping the strongest coverage where discs
 * overlap, as one filled path does. Positions and clipping as in stampDots.
 */
export function stampDiscs(
  cov: Uint8Array,
  pos: Float32Array,
  k: { ax: number; bx: number; ay: number; by: number },
  v: StampView,
  disc: { side: number; mask: Float32Array },
): void {
  const n = pos.length >> 1;
  const { side, mask } = disc;
  const half = side / 2;
  for (let i = 0; i < n; i++) {
    const x = k.ax * pos[2 * i + 1] + k.bx;
    const y = k.ay * pos[2 * i] + k.by;
    if (x < v.lo || x > v.hi || y < v.lo || y > v.hi) continue;
    const x0 = Math.round(x * v.dpr - half);
    const y0 = Math.round(y * v.dpr - half);
    for (let dy = 0; dy < side; dy++) {
      const yy = y0 + dy;
      if (yy < 0 || yy >= v.height) continue;
      for (let dx = 0; dx < side; dx++) {
        const xx = x0 + dx;
        if (xx < 0 || xx >= v.width) continue;
        const m = Math.round(mask[dy * side + dx] * 255);
        const p = yy * v.width + xx;
        if (m > cov[p]) cov[p] = m;
      }
    }
  }
}

/** Coverage as pixels of one colour whose alpha is the coverage; uncovered pixels stay clear. */
export function coverageToPixels(cov: Uint8Array, out: Uint32Array, rgb: [number, number, number]): void {
  const table = new Uint32Array(256);
  for (let a = 1; a < 256; a++) table[a] = packRgba(rgb[0], rgb[1], rgb[2], a);
  for (let p = 0; p < cov.length; p++) out[p] = table[cov[p]];
}

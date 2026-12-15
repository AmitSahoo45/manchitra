// Pure pieces of the sky canvas: when each light comes on in the opening, and which dot is under
// the pointer. Tested without a canvas.

const GOLDEN = 0.6180339887498949;
/** Lights come on over this share of the opening; the rest of it is the last lights settling. */
const SPREAD = 0.92;

/**
 * Each dot's light-on time as a share of the opening (0 to 1), spread evenly by the golden ratio,
 * and the dots in the order their lights come on. Places are listed by name, so neighbours in the
 * list are not neighbours on the ground, and the lights come on all over at once.
 */
export function onsetOrder(n: number): { order: Uint32Array; onset: Float32Array } {
  const onset = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Squared, so the lights start slowly and come on faster towards the end.
    const u = (i * GOLDEN) % 1;
    onset[i] = Math.sqrt(u) * SPREAD;
  }
  const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => onset[a] - onset[b]);
  return { order, onset };
}

/** How many dots have their light on at time t (0 to 1): a prefix of `order`. */
export function litCount(order: Uint32Array, onset: Float32Array, t: number): number {
  let lo = 0;
  let hi = order.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (onset[order[mid]] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface Grid {
  cell: number;
  cols: number;
  rows: number;
  /** For each cell, the dots in it: start[c] to start[c + 1] in `items`. */
  start: Uint32Array;
  items: Uint32Array;
}

/** Dots by square cells of `cell` CSS pixels, for finding the dot under the pointer. */
export function buildGrid(xs: Float32Array, ys: Float32Array, width: number, height: number, cell: number): Grid {
  const cols = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(height / cell));
  const cellOf = new Int32Array(xs.length);
  const count = new Uint32Array(cols * rows + 1);
  for (let i = 0; i < xs.length; i++) {
    const cx = Math.floor(xs[i] / cell);
    const cy = Math.floor(ys[i] / cell);
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows || !Number.isFinite(xs[i] + ys[i])) {
      cellOf[i] = -1;
      continue;
    }
    cellOf[i] = cy * cols + cx;
    count[cellOf[i] + 1]++;
  }
  for (let c = 1; c < count.length; c++) count[c] += count[c - 1];
  const start = count.slice();
  const fill = count.slice();
  const items = new Uint32Array(start[start.length - 1]);
  for (let i = 0; i < xs.length; i++) if (cellOf[i] >= 0) items[fill[cellOf[i]]++] = i;
  return { cell, cols, rows, start, items };
}

/** The dot nearest to (x, y) within `radius` CSS pixels, or null. */
export function nearest(g: Grid, xs: Float32Array, ys: Float32Array, x: number, y: number, radius: number): number | null {
  let best: number | null = null;
  let bestD = radius * radius;
  const x0 = Math.max(0, Math.floor((x - radius) / g.cell));
  const x1 = Math.min(g.cols - 1, Math.floor((x + radius) / g.cell));
  const y0 = Math.max(0, Math.floor((y - radius) / g.cell));
  const y1 = Math.min(g.rows - 1, Math.floor((y + radius) / g.cell));
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      const c = cy * g.cols + cx;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const i = g.items[k];
        const d = (xs[i] - x) ** 2 + (ys[i] - y) ** 2;
        if (d <= bestD) {
          bestD = d;
          best = i;
        }
      }
    }
  }
  return best;
}

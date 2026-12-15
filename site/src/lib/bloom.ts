// The opening move of the dot view: every decoded dot leaves the middle of India and travels to
// where the model puts it. Dots leave at different moments, so the shape fills in rather than
// jumping. Pure, so it is tested without a canvas.

const SPREAD = 0.45; // the latest a dot may leave, as a share of the whole time
const GOLDEN = 0.6180339887498949;

/** When dot i leaves, as a share of the whole time: spread evenly by the golden ratio. */
function delayOf(i: number): number {
  return ((i * GOLDEN) % 1) * SPREAD;
}

/** Every dot's delay, worked out once for the whole animation. */
export function bloomDelays(n: number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = delayOf(i);
  return out;
}

/** How far a dot with this delay has travelled (0 to 1) at time t (0 to 1), with an ease-out. */
export function bloomAt(t: number, delay: number): number {
  const local = Math.min(1, Math.max(0, (t - delay) / (1 - SPREAD)));
  return 1 - (1 - local) ** 3;
}

/** How far dot i has travelled (0 to 1) at time t (0 to 1), with an ease-out. */
export function bloomProgress(t: number, i: number): number {
  return bloomAt(t, delayOf(i));
}

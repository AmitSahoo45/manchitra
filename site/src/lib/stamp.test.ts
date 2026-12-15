import { describe, expect, it } from "vitest";
import {
  coverageToPixels,
  discMask,
  overTable,
  packRgba,
  squareSide,
  stampDiscs,
  stampDots,
  stampInto,
} from "./stamp";

const W = 8;
const H = 8;
const identity = { ax: 1, bx: 0, ay: 1, by: 0 }; // x = lon, y = lat, in CSS px
const view = { width: W, height: H, dpr: 1, side: 2, lo: 0, hi: 8 };

function frameOf(base: Uint32Array) {
  return { out: new Uint32Array(W * H), base };
}

describe("dots stamped into a pixel buffer for frames in motion", () => {
  it("lays the dot colour over the rings below it, from a table indexed by the rings' alpha", () => {
    const base = new Uint32Array(W * H);
    base[3 * W + 3] = packRgba(10, 20, 30, 255);
    const over = new Uint32Array(256).map((_, a) => 1000 + a);
    const f = frameOf(base);
    // A dot at x 4, y 4 with a 2 px stamp covers pixels 3 and 4 of rows 3 and 4.
    stampDots(f.out, f.base, new Float32Array([4, 4]), identity, view, over);
    expect(f.out[3 * W + 3]).toBe(1255);
    expect(f.out[3 * W + 4]).toBe(1000);
    expect(f.out[4 * W + 4]).toBe(1000);
    expect(f.out[5 * W + 5]).toBe(0);
  });

  it("covers a pixel once however many dots land on it, as one filled path does", () => {
    const f = frameOf(new Uint32Array(W * H));
    const over = new Uint32Array(256).map(() => 7);
    stampDots(f.out, f.base, new Float32Array([4, 4, 4, 4]), identity, view, over);
    expect(f.out[3 * W + 3]).toBe(7);
  });

  it("starts each frame from the rings alone", () => {
    const f = frameOf(new Uint32Array(W * H));
    const over = new Uint32Array(256).map(() => 7);
    stampDots(f.out, f.base, new Float32Array([2, 2]), identity, view, over);
    stampDots(f.out, f.base, new Float32Array([6, 6]), identity, view, over);
    expect(f.out[1 * W + 1]).toBe(0);
    expect(f.out[5 * W + 5]).toBe(7);
  });

  it("leaves out dots outside the drawing area, as the canvas path does", () => {
    const f = frameOf(new Uint32Array(W * H));
    const over = new Uint32Array(256).map(() => 7);
    stampDots(f.out, f.base, new Float32Array([4, 9]), identity, { ...view, hi: 7 }, over);
    expect(f.out.every((v) => v === 0)).toBe(true);
  });

  it("works in device pixels when the screen is denser than CSS pixels", () => {
    const big = { ...view, width: 16, height: 16, dpr: 2, side: 4, hi: 8 };
    const out = new Uint32Array(256);
    const over = new Uint32Array(256).map(() => 7);
    stampDots(out, new Uint32Array(256), new Float32Array([4, 4]), identity, big, over);
    expect(out[6 * 16 + 6]).toBe(7);
    expect(out[9 * 16 + 9]).toBe(7);
    expect(out[10 * 16 + 10]).toBe(0);
  });
});

describe("a second set of dots on the same frame", () => {
  it("keeps the dots already drawn and still takes its colour from the rings' alpha", () => {
    const base = new Uint32Array(W * H);
    base[5 * W + 5] = packRgba(10, 20, 30, 255);
    const f = frameOf(base);
    stampDots(f.out, f.base, new Float32Array([2, 2]), identity, view, new Uint32Array(256).map(() => 7));
    stampInto(f.out, f.base, new Float32Array([6, 6]), identity, view, new Uint32Array(256).map((_, a) => 9000 + a));
    expect(f.out[1 * W + 1]).toBe(7);
    expect(f.out[5 * W + 5]).toBe(9255);
    expect(f.out[6 * W + 6]).toBe(9000);
  });
});

describe("the colour of a dot over the rings", () => {
  it("is the dot colour at its own alpha where there is no ring", () => {
    const t = overTable([122, 128, 159], [183, 121, 10], 0.45);
    expect(t[0]).toBe(packRgba(183, 121, 10, 115));
  });

  it("mixes the two colours, opaque, over a solid ring", () => {
    const t = overTable([0, 0, 0], [200, 100, 50], 0.5);
    expect(t[255]).toBe(packRgba(100, 50, 25, 255));
  });
});

describe("dots at rest drawn as discs from a coverage mask", () => {
  it("covers about the area of the circle, fully at the centre and symmetric", () => {
    const d = discMask(3);
    const total = d.mask.reduce((a, v) => a + v, 0);
    expect(total).toBeCloseTo(Math.PI * 9, 0);
    const c = Math.floor(d.side / 2);
    expect(d.mask[c * d.side + c]).toBe(1);
    expect(d.mask[0]).toBeLessThan(0.2);
    expect(d.mask[d.side - 1]).toBeCloseTo(d.mask[(d.side - 1) * d.side], 6);
  });

  it("keeps the strongest coverage where discs overlap, as one filled path does", () => {
    const cov = new Uint8Array(W * H);
    const d = discMask(1.5);
    stampDiscs(cov, new Float32Array([4, 4, 4, 4]), identity, view, d);
    const c = 4 * W + 4;
    expect(cov[c]).toBe(255);
    const once = new Uint8Array(W * H);
    stampDiscs(once, new Float32Array([4, 4]), identity, view, d);
    expect([...cov]).toEqual([...once]);
  });

  it("leaves out discs outside the drawing area", () => {
    const cov = new Uint8Array(W * H);
    stampDiscs(cov, new Float32Array([9, 4]), identity, { ...view, hi: 7 }, discMask(1.5));
    expect(cov.every((v) => v === 0)).toBe(true);
  });

  it("turns coverage into pixels of one colour whose alpha is the coverage", () => {
    const cov = new Uint8Array([0, 128, 255]);
    const out = new Uint32Array(3);
    coverageToPixels(cov, out, [183, 121, 10]);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(packRgba(183, 121, 10, 128));
    expect(out[2]).toBe(packRgba(183, 121, 10, 255));
  });
});

describe("pixel words and square dots", () => {
  it("packs a colour so its bytes read red, green, blue, alpha in memory, as ImageData expects", () => {
    expect([...new Uint8Array(new Uint32Array([packRgba(1, 2, 3, 4)]).buffer)]).toEqual([1, 2, 3, 4]);
  });

  it("sizes a dot in motion to about the area of the disc it settles into, so the cloud does not lighten at rest", () => {
    for (const r of [1.1, 1.5]) {
      for (const dpr of [1, 2, 3]) {
        const side = squareSide(r, dpr);
        const ratio = (side * side) / (Math.PI * (r * dpr) ** 2);
        expect(ratio).toBeGreaterThan(0.85);
        expect(ratio).toBeLessThan(1.3);
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { accumulate, emphasisBoost, exposureFor, gaussKernel, lightSizes, quantile, ramp, toneMap } from "./light";
import { packRgba } from "./stamp";

describe("gaussKernel", () => {
  it("is 1 at the centre, symmetric, and cut at three sigma", () => {
    const k = gaussKernel(1);
    expect(k.side).toBe(7);
    expect(k.mask[3 * 7 + 3]).toBe(1);
    expect(k.mask[0]).toBeCloseTo(k.mask[k.mask.length - 1], 12);
    expect(k.mask[3 * 7 + 4]).toBeCloseTo(Math.exp(-0.5), 6);
  });
});

describe("accumulate", () => {
  const k = gaussKernel(0.5); // side 5: cut at ceil(1.5) = 2 pixels

  it("adds one kernel per point, times the weight", () => {
    const f = new Float32Array(100);
    accumulate(f, 10, 10, new Float32Array([4, 4]), new Float32Array([4, 4]), k, 0.5);
    expect(f[4 * 10 + 4]).toBeCloseTo(1, 6);
    expect(f[4 * 10 + 5]).toBeCloseTo(Math.exp(-2), 6);
  });

  it("leaves out points off the field or not a number, and clips at the edge", () => {
    const f = new Float32Array(100);
    accumulate(f, 10, 10, new Float32Array([-50, Number.NaN, 0]), new Float32Array([3, 3, 0]), k);
    expect(f[0]).toBeCloseTo(1, 6);
    let sum = 0;
    for (const v of f) sum += v;
    // The point at the corner keeps the quarter of its kernel that falls on the field.
    let quarter = 0;
    for (let dy = 0; dy <= 2; dy++) for (let dx = 0; dx <= 2; dx++) quarter += Math.exp(-2 * (dx * dx + dy * dy));
    expect(sum).toBeCloseTo(quarter, 5);
  });

  it("uses only the first `count` points", () => {
    const f = new Float32Array(100);
    accumulate(f, 10, 10, new Float32Array([2, 7]), new Float32Array([2, 7]), k, 1, 1);
    expect(f[2 * 10 + 2]).toBeCloseTo(1, 6);
    expect(f[7 * 10 + 7]).toBe(0);
  });
});

describe("quantile", () => {
  it("is taken over lit pixels only", () => {
    const f = new Float32Array(3000);
    for (let i = 0; i < 1000; i++) f[i] = i + 1;
    expect(quantile(f, 0.5)).toBeGreaterThan(498);
    expect(quantile(f, 0.5)).toBeLessThan(502);
    expect(quantile(f, 1)).toBeCloseTo(1000, 0);
  });

  it("is 0 for a dark field", () => {
    expect(quantile(new Float32Array(10), 0.9)).toBe(0);
  });
});

describe("exposureFor", () => {
  it("shows the value at the level asked for", () => {
    const e = exposureFor(4, 0.8);
    expect(1 - Math.exp(-e * 4)).toBeCloseTo(0.8, 9);
  });
});

describe("ramp and toneMap", () => {
  const table = ramp([
    { at: 0, rgb: [0, 0, 0], a: 0 },
    { at: 1, rgb: [255, 255, 255], a: 1 },
  ]);

  it("runs from the first stop to the last", () => {
    expect(table[0]).toBe(packRgba(0, 0, 0, 0));
    expect(table[255]).toBe(packRgba(255, 255, 255, 255));
    expect(table[128]).toBe(packRgba(128, 128, 128, 128));
  });

  it("leaves dark pixels clear and brings strong light to the last stop", () => {
    const out = new Uint32Array(3);
    toneMap(new Float32Array([0, 1e6, 0.5]), 1, table, out);
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(table[255]);
    expect(out[2]).toBe(table[Math.round((1 - Math.exp(-0.5)) * 255)]);
  });
});

describe("lightSizes", () => {
  it("grows the lights where places have room and shrinks them where they crowd", () => {
    const wide = lightSizes(18802, 850 * 828);
    expect(wide.core).toBeCloseTo(0.84, 1);
    expect(wide.sigma).toBeCloseTo(2.75, 1);
    const phone = lightSizes(18802, 366 * 440);
    expect(phone.core).toBeLessThan(wide.core);
    expect(phone.sigma).toBeLessThan(wide.sigma);
  });

  it("keeps the lights between a smallest and a largest size", () => {
    expect(lightSizes(1e9, 1)).toEqual({ core: 0.5, sigma: 1.1 });
    expect(lightSizes(1, 1e9)).toEqual({ core: 1.3, sigma: 3.2 });
  });
});

describe("emphasisBoost", () => {
  it("leaves the lights alone when every place is lit", () => {
    expect(emphasisBoost(18802, 18802)).toEqual({ halo: 1, core: 1 });
    expect(emphasisBoost(18802, 0)).toEqual({ halo: 1, core: 1 });
  });

  it("brightens and enlarges a few lit places, within limits", () => {
    expect(emphasisBoost(18802, 193)).toEqual({ halo: 6, core: 2.2 });
    const villages = emphasisBoost(18802, 11155);
    expect(villages.halo).toBeCloseTo(Math.sqrt(18802 / 11155), 6);
    expect(villages.core).toBeCloseTo(0.9 * Math.sqrt(villages.halo), 6);
  });
});

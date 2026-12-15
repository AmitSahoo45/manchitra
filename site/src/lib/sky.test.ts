import { describe, expect, it } from "vitest";
import { buildGrid, litCount, nearest, onsetOrder } from "./sky";

describe("onsetOrder", () => {
  it("lists every dot once, in the order the lights come on", () => {
    const { order, onset } = onsetOrder(1000);
    expect(new Set(order).size).toBe(1000);
    for (let i = 1; i < order.length; i++) expect(onset[order[i]]).toBeGreaterThanOrEqual(onset[order[i - 1]]);
    expect(Math.max(...onset)).toBeLessThan(1);
    expect(Math.min(...onset)).toBeGreaterThanOrEqual(0);
  });
});

describe("litCount", () => {
  it("counts the dots whose light is on at time t, slowly at first and faster at the end", () => {
    const { order, onset } = onsetOrder(500);
    expect(litCount(order, onset, 0)).toBeLessThanOrEqual(1);
    expect(litCount(order, onset, 1)).toBe(500);
    const half = litCount(order, onset, 0.5);
    expect(half).toBeGreaterThan(100);
    expect(half).toBeLessThan(250);
  });
});

describe("nearest", () => {
  const xs = new Float32Array([10, 50, 52, 300]);
  const ys = new Float32Array([10, 50, 50, 300]);
  const grid = buildGrid(xs, ys, 400, 400, 16);

  it("finds the closest dot within the radius", () => {
    expect(nearest(grid, xs, ys, 51.5, 50, 10)).toBe(2);
    expect(nearest(grid, xs, ys, 12, 12, 10)).toBe(0);
  });

  it("finds nothing when no dot is within the radius", () => {
    expect(nearest(grid, xs, ys, 150, 150, 10)).toBeNull();
  });

  it("looks across cell borders", () => {
    // 47.9 sits in another cell from the dot at 50, 2.1 px away.
    expect(nearest(grid, xs, ys, 47.9, 50, 5)).toBe(1);
  });

  it("leaves out dots off the canvas", () => {
    const g = buildGrid(new Float32Array([-5, 500]), new Float32Array([10, 10]), 400, 400, 16);
    expect(nearest(g, new Float32Array([-5, 500]), new Float32Array([10, 10]), 0, 10, 10)).toBeNull();
  });
});

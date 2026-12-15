import { describe, expect, it } from "vitest";
import { chartDomain, linear, niceTicks } from "./scale";

describe("linear", () => {
  it("maps the domain onto the range, both ways round", () => {
    const x = linear([0, 600], [40, 340]);
    expect(x(0)).toBe(40);
    expect(x(300)).toBe(190);
    expect(x(600)).toBe(340);
    const y = linear([400, 700], [200, 0]);
    expect(y(400)).toBe(200);
    expect(y(700)).toBe(0);
  });
});

describe("niceTicks", () => {
  it("steps by 1, 2 or 5 times a power of ten and covers the domain", () => {
    expect(niceTicks(0, 600, 4)).toEqual([0, 200, 400, 600]);
    expect(niceTicks(-120, 340, 5)).toEqual([-100, 0, 100, 200, 300]);
    expect(niceTicks(430, 690, 4)).toEqual([450, 500, 550, 600, 650]);
  });
});

describe("a chart's domain", () => {
  it("is symmetric about zero when asked, with room past the largest value", () => {
    expect(chartDomain([-102, 100, 7], true)).toEqual([-125, 125]);
  });

  it("hugs the values otherwise, on round numbers", () => {
    const [lo, hi] = chartDomain([-120, 435], false);
    expect(lo).toBeLessThanOrEqual(-120);
    expect(hi).toBeGreaterThanOrEqual(435);
    expect(Math.abs(lo % 50)).toBe(0);
    expect(hi % 50).toBe(0);
  });

  it("always takes in zero, the spelling-only line", () => {
    const [lo] = chartDomain([200, 400], false);
    expect(lo).toBeLessThanOrEqual(0);
  });
});

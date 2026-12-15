import { describe, expect, it } from "vitest";
import { bloomAt, bloomDelays, bloomProgress } from "./bloom";

describe("bloomProgress", () => {
  it("starts every dot at 0 and ends every dot at 1", () => {
    for (const i of [0, 1, 17, 18801]) {
      expect(bloomProgress(0, i)).toBe(0);
      expect(bloomProgress(1, i)).toBe(1);
    }
  });

  it("staggers the dots, so at mid-time some have landed and some have not left", () => {
    const mid = Array.from({ length: 200 }, (_, i) => bloomProgress(0.5, i));
    expect(Math.min(...mid)).toBeLessThan(0.35);
    expect(Math.max(...mid)).toBeGreaterThan(0.85);
  });

  it("never moves a dot backwards", () => {
    let last = 0;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const p = bloomProgress(Math.min(t, 1), 42);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
  });
});

describe("the bloom's delays, worked out once", () => {
  it("give the same progress as working each dot out every frame", () => {
    const delays = bloomDelays(50);
    for (const t of [0, 0.2, 0.5, 0.9, 1]) {
      for (const i of [0, 1, 7, 49]) expect(bloomAt(t, delays[i])).toBeCloseTo(bloomProgress(t, i), 6);
    }
  });
});

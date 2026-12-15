import { describe, expect, it } from "vitest";
import { fitCoefficients, skyRect, WIDE } from "./fit";

describe("fitCoefficients", () => {
  it("centres India's bounds inside the rectangle, north up", () => {
    const r = { x: 400, y: 0, width: 600, height: 800, padding: 20 };
    const k = fitCoefficients(r);
    const x = (lon: number) => k.ax * lon + k.bx;
    const y = (lat: number) => k.ay * lat + k.by;
    // The middle of the fixed bounds (lat 6 to 37.5, lon 68 to 97.5) lands in the middle.
    expect(x((68 + 97.5) / 2)).toBeCloseTo(700);
    expect(y((6 + 37.5) / 2)).toBeCloseTo(400);
    // Every corner stays inside the rectangle less its padding.
    for (const lon of [68, 97.5]) {
      expect(x(lon)).toBeGreaterThanOrEqual(r.x + r.padding - 1e-9);
      expect(x(lon)).toBeLessThanOrEqual(r.x + r.width - r.padding + 1e-9);
    }
    for (const lat of [6, 37.5]) {
      expect(y(lat)).toBeGreaterThanOrEqual(r.y + r.padding - 1e-9);
      expect(y(lat)).toBeLessThanOrEqual(r.y + r.height - r.padding + 1e-9);
    }
    expect(y(37.5)).toBeLessThan(y(6));
  });
});

describe("skyRect", () => {
  it("puts India in the right part of a wide screen, leaving the left for text", () => {
    const r = skyRect(1440, 900);
    expect(r.x).toBeGreaterThan(1440 * 0.3);
    expect(r.x + r.width).toBe(1440);
    expect(r.height).toBe(900);
  });

  it("puts India across the whole width of a phone, from 13% to 62% of its height", () => {
    // The stylesheet starts the key and the prompt at 62svh, just below India.
    const r = skyRect(390, 844);
    expect(r.x).toBe(0);
    expect(r.width).toBe(390);
    expect(r.y).toBe(Math.round(844 * 0.13));
    expect(r.y + r.height).toBe(Math.round(844 * 0.62));
  });

  it("switches at the same width as the stylesheet", () => {
    expect(skyRect(WIDE, 800).x).toBeGreaterThan(0);
    expect(skyRect(WIDE - 1, 800).x).toBe(0);
  });
});

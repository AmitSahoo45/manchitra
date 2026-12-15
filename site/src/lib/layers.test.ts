import { describe, expect, it } from "vitest";
import { layerStrength } from "./layers";

describe("how much each layer knows", () => {
  it("is 1 at the layer with the lowest error and the floor height at or above spelling only", () => {
    const s = layerStrength([700, 536, 500, 450, 470], 536);
    expect(s[3]).toBe(1);
    expect(s[0]).toBeCloseTo(0.06);
    expect(s[1]).toBeCloseTo(0.06);
    expect(s[2]).toBeGreaterThan(0.06);
    expect(s[2]).toBeLessThan(s[4]);
  });

  it("gives every layer the floor height when no layer beats spelling only", () => {
    expect(layerStrength([700, 600], 536)).toEqual([0.06, 0.06]);
  });

  it("treats a missing layer as knowing nothing", () => {
    expect(layerStrength([null, 450], 536)).toEqual([0.06, 1]);
  });
});

describe("bars on one scale for every model", () => {
  it("measure each layer against the best layer of any model, not the model's own best", () => {
    const s = layerStrength([700, 536, 516], 536, 433);
    expect(s[2]).toBeCloseTo(0.06 + 0.94 * (20 / 103), 5);
  });

  it("never pass full height when the shared best is lower than the model's own", () => {
    expect(Math.max(...layerStrength([600, 516], 536, 433))).toBeLessThan(1);
  });
});

import { describe, expect, it } from "vitest";
import { typicalPlace } from "./example";
import type { PlacesJson } from "./data";

const places: PlacesJson = {
  id: [1, 2, 3, 4, 5],
  name: ["A", "B", "C", "D", "E"],
  state: ["S", "S", "S", "S", "S"],
  tier: ["city", "town", "village", "village", "village"],
  lat: [20, 20, 20, 20, 20],
  lon: [80, 80, 80, 80, 80],
};

// Degrees of latitude north of each place (1 degree is about 111 km).
const model = new Float32Array([21, 80, 23, 80, 22, 80, 20, 80, 24, 80]); // errors 1, 3, 2, 0, 4
const spelling = new Float32Array([22, 80, 27, 80, 22, 80, 22, 80, 27, 80]); // errors 2, 7, 2, 2, 7
// Gains over spelling: 1, 4, 0, 2, 3; sorted 0 (C), 1 (A), 2 (D), 3 (E), 4 (B): the middle is D.
// The model's median error is C, so the two rules pick different places here.

describe("the example place in the hero", () => {
  it("is the place whose gain over spelling only is the median gain", () => {
    expect(typicalPlace(places, model, spelling)).toBe(3);
  });

  it("is the place with the median error when one set of dots is shown alone", () => {
    expect(typicalPlace(places, model, model)).toBe(2);
  });

  it("waits for both sets of dots", () => {
    expect(typicalPlace(places, model, null)).toBeNull();
    expect(typicalPlace(places, null, spelling)).toBeNull();
  });
});

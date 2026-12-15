import { expect, test } from "vitest";
import { describeError, describeShort, direction8, distanceKm, errorAt } from "./describe";

test("error text gives distance and direction only", () => {
  expect(describeError(141.6, "south-west")).toBe("142 km south-west of its real position");
  expect(describeError(0.4, "north")).toBe("less than 1 km from its real position");
});

test("direction from the real position to the decoded one", () => {
  expect(direction8(20, 80, 21, 80)).toBe("north");
  expect(direction8(20, 80, 19, 79)).toBe("south-west");
  expect(direction8(20, 80, 20, 81)).toBe("east");
  expect(direction8(20, 80, 21, 81)).toBe("north-east");
});

test("great-circle distance in km", () => {
  // One degree of latitude is about 111.2 km on the mean Earth radius.
  expect(distanceKm(20, 80, 21, 80)).toBeCloseTo(111.19, 1);
  expect(distanceKm(20, 80, 20, 80)).toBe(0);
});

test("short error text keeps distance and direction and drops the rest", () => {
  expect(describeShort(141.6, "south-west")).toBe("142 km south-west");
  expect(describeShort(0.4, "north")).toBe("less than 1 km off");
});

test("a place's error under one set of dots", () => {
  const places = { id: [1], name: ["A"], state: ["S"], tier: ["town"], lat: [20], lon: [80] };
  const e = errorAt(places, new Float32Array([21, 80]), 0);
  expect(e?.direction).toBe("north");
  expect(e?.km).toBeCloseTo(111.19, 1);
  expect(errorAt(places, undefined, 0)).toBeNull();
});

test("short error text groups thousands the way the rest of the page does", () => {
  expect(describeShort(1161.2, "north-west")).toBe("1,161 km north-west");
});

test("the long error sentence groups thousands too", () => {
  expect(describeError(1161.2, "north-west")).toBe("1,161 km north-west of its real position");
});

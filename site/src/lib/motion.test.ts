import { expect, test } from "vitest";
import { durationMs } from "./motion";

test("CSS durations in either unit become milliseconds", () => {
  expect(durationMs("600ms")).toBe(600);
  expect(durationMs(" .6s")).toBe(600);
  expect(durationMs("0s")).toBe(0);
  expect(durationMs("")).toBe(0);
});

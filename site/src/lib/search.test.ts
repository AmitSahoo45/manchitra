import { expect, test } from "vitest";
import { buildIndex, normalizeName, search } from "./search";

const index = buildIndex({
  name: ["Balasore", "Balasore Road", "Bhubaneswar", "Nabalasore", "Puri", "Purini"],
  state: ["Odisha", "Odisha", "Odisha", "Odisha", "Odisha", "Odisha"],
  tier: ["city", "village", "city", "village", "city", "village"],
});

test("search accepts accents and capitals", () => {
  expect(normalizeName("  Bhubanēśwar ")).toBe("bhubaneswar");
  expect(search(index, "BALASORE")[0].name).toBe("Balasore");
  expect(search(index, "zzzz")).toEqual([]);
});

test("exact match first, then prefix, then substring", () => {
  expect(search(index, "balasore").map((h) => h.name)).toEqual([
    "Balasore",
    "Balasore Road",
    "Nabalasore",
  ]);
  expect(search(index, "puri").map((h) => h.row)).toEqual([4, 5]);
});

test("a blank query finds nothing and the limit holds", () => {
  expect(search(index, "   ")).toEqual([]);
  expect(search(index, "a", 2)).toHaveLength(2);
});

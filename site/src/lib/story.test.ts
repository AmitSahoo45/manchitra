import { describe, expect, it } from "vitest";
import { fakeModel } from "../test/model";
import {
  duelHeading,
  heldOut,
  scoreHeading,
  sizeHeading,
  skyMode,
  spearman,
  stepAt,
  tierCount,
  tierHeading,
  tierMask,
} from "./story";

describe("skyMode", () => {
  it("shows the model's lights in the opening and the first screen, spelling only's on the second", () => {
    expect(skyMode("opening")).toEqual({ use: "model", emphasis: null, dim: false, marks: true });
    expect(skyMode("model").use).toBe("model");
    expect(skyMode("spelling").use).toBe("spelling");
  });

  it("lights one kind of place at a time on the cities and villages screens", () => {
    expect(skyMode("city").emphasis).toBe("city");
    expect(skyMode("village").emphasis).toBe("village");
  });

  it("dims the sky while a chart has the screen, and keeps the picked town's trail to the opening", () => {
    expect(skyMode("layers").dim).toBe(true);
    expect(skyMode("size").dim).toBe(true);
    expect(skyMode("lanes").dim).toBe(false);
    expect(skyMode("model").marks).toBe(false);
  });
});

describe("tierMask", () => {
  it("marks the places of one tier", () => {
    expect([...tierMask(["city", "village", "town", "city"], "city")]).toEqual([1, 0, 0, 1]);
  });
});

describe("spearman", () => {
  it("is -1 for a perfectly falling order and 1 for a rising one", () => {
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1, 12);
    expect(spearman([1, 2, 3, 4], [1, 5, 9, 20])).toBeCloseTo(1, 12);
  });

  it("gives tied values their average rank", () => {
    expect(spearman([1, 2, 3], [5, 5, 9])).toBeCloseTo(0.866, 3);
  });
});

describe("sizeHeading", () => {
  it("speaks of a tendency only when the ranks fall clearly", () => {
    expect(sizeHeading(-0.82)).toBe("Bigger models tend to get closer");
    expect(sizeHeading(-0.2)).toBe("Size alone does not decide how close a model gets");
    expect(sizeHeading(0.7)).toBe("Size alone does not decide how close a model gets");
  });
});

describe("duelHeading", () => {
  it("follows the gain's interval, not the medians alone", () => {
    expect(duelHeading(fakeModel({ label: "Llama-3.1-8B", gain_ci_lo: 7, gain_ci_hi: 77 }))).toBe(
      "Llama-3.1-8B beats a guess from the spelling alone",
    );
    expect(duelHeading(fakeModel({ label: "Qwen3-8B", gain_ci_lo: -20, gain_ci_hi: 30 }))).toBe(
      "Qwen3-8B does about as well as a guess from the spelling alone",
    );
    expect(duelHeading(fakeModel({ label: "X-1B", gain_ci_lo: -90, gain_ci_hi: -10 }))).toBe(
      "X-1B does worse than a guess from the spelling alone",
    );
  });
});

describe("the cities and villages headings", () => {
  const seven = Array.from({ length: 7 }, (_, i) => fakeModel({ key: `m${i}` }));

  it("counts the models whose whole city or village interval clears the spelling", () => {
    expect(tierHeading(seven, "city")).toBe("All seven models beat the spelling on cities");
    expect(tierHeading(seven, "village")).toBe("None of the seven models beats the spelling on villages");
    expect(tierHeading(seven.slice(0, 2), "city")).toBe("Both models beat the spelling on cities");
  });

  it("counts the models that do clearly worse", () => {
    const worse = fakeModel({
      key: "w",
      tiers: [{ tier: "village", n: 11155, median_km: 560, floor_median_km: 491, gain_km: -69, gain_ci_lo: -120, gain_ci_hi: -24 }],
    });
    expect(tierCount([...seven.slice(0, 6), worse], "village")).toEqual({ n: 7, better: 0, worse: 1 });
  });
});

describe("the scorecard heading and the held-out count", () => {
  it("counts clear wins over the spelling", () => {
    const unclear = fakeModel({ key: "u", gain_ci_lo: -17, gain_ci_hi: 54 });
    expect(scoreHeading([fakeModel(), unclear])).toBe("One of two models beats a guess from the spelling alone");
  });

  it("adds the places of every tier", () => {
    expect(heldOut(fakeModel())).toBe(13802);
    expect(heldOut(fakeModel({ tiers: [] }))).toBe(0);
  });
});

describe("stepAt", () => {
  const screens = [
    { step: "opening" as const, top: -900, bottom: 0 },
    { step: "model" as const, top: 0, bottom: 800 },
    { step: "spelling" as const, top: 800, bottom: 1600 },
  ];

  it("picks the screen across the line, whichever way the page last moved", () => {
    expect(stepAt(screens, 400)).toBe("model");
    expect(stepAt(screens, 1200)).toBe("spelling");
  });

  it("gives a line on a shared edge to the screen below it, so exactly one is current", () => {
    expect(stepAt(screens, 800)).toBe("spelling");
    expect(stepAt(screens, 0)).toBe("model");
  });

  it("gives nothing when the line falls in a gap or past the last screen", () => {
    expect(stepAt([{ step: "model", top: 0, bottom: 300 }, { step: "spelling", top: 500, bottom: 900 }], 400)).toBeNull();
    expect(stepAt(screens, 2000)).toBeNull();
  });
});

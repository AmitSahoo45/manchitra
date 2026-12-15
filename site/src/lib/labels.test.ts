import { describe, expect, it } from "vitest";
import { commonValue, countWord, interval, ofModels, sizeText, shortName, tierPlural, verdict } from "./labels";

describe("a model's short name", () => {
  it("drops the -Base suffix and its date, and keeps the rest of the name", () => {
    expect(shortName("Mistral-Small-3.1-24B-Base-2503")).toBe("Mistral-Small-3.1-24B");
    expect(shortName("Qwen3-1.7B-Base")).toBe("Qwen3-1.7B");
    expect(shortName("Llama-3.1-8B")).toBe("Llama-3.1-8B");
    expect(shortName("sarvam-m")).toBe("sarvam-m");
  });
});

describe("a model's size", () => {
  it("keeps one decimal below ten billion and none above", () => {
    expect(sizeText(1.7)).toBe("1.7B");
    expect(sizeText(8)).toBe("8.0B");
    expect(sizeText(24)).toBe("24B");
  });
});

describe("the verdict on a gain", () => {
  it("calls a gain whose whole interval sits above zero a win", () => {
    expect(verdict(7, 77)).toBe("better");
  });
  it("calls a gain whose whole interval sits below zero a loss", () => {
    expect(verdict(-93, -2)).toBe("worse");
  });
  it("calls a gain whose interval crosses zero no clear difference", () => {
    expect(verdict(-17, 54)).toBe("unclear");
  });
  it("says nothing when the interval is missing", () => {
    expect(verdict(null, 54)).toBe("unclear");
  });
});

describe("tier names", () => {
  it("are plural and capitalised for headings", () => {
    expect(tierPlural("city")).toBe("Cities");
    expect(tierPlural("village")).toBe("Villages");
  });
});

describe("counts in headings", () => {
  it("are words up to ten and figures above", () => {
    expect(countWord(0)).toBe("no");
    expect(countWord(2)).toBe("two");
    expect(countWord(10)).toBe("ten");
    expect(countWord(12)).toBe("12");
  });
});

describe("an interval in words", () => {
  it("writes negative ends with a true minus sign, as the axes do", () => {
    expect(interval(-17, 54)).toBe("95%: \u221217 to 54");
    expect(interval(-93, -2)).toBe("95%: \u221293 to \u22122");
  });
});

describe("how many of the models", () => {
  it("takes a singular verb for one and none, and a plural verb otherwise", () => {
    expect(ofModels(1, 2, "beats", "beat")).toBe("one of two models beats");
    expect(ofModels(2, 6, "beats", "beat")).toBe("two of six models beat");
    expect(ofModels(0, 6, "beats", "beat")).toBe("none of the six models beats");
    expect(ofModels(0, 2, "beats", "beat")).toBe("neither model beats");
  });

  it("says all or both when every model does", () => {
    expect(ofModels(6, 6, "beats", "beat")).toBe("all six models beat");
    expect(ofModels(2, 2, "beats", "beat")).toBe("both models beat");
    expect(ofModels(1, 1, "beats", "beat")).toBe("the model beats");
  });
});

describe("a value every model shares", () => {
  it("is that value when all agree to the nearest km, and null otherwise", () => {
    expect(commonValue([490.3, 490.2, null])).toBeCloseTo(490.3);
    expect(commonValue([490, 520])).toBeNull();
    expect(commonValue([null])).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import type { ModelEntry, PlacesJson } from "./data";
import {
  exampleNote,
  failedText,
  formatHash,
  hoverLines,
  imageWords,
  modelLine,
  parseHash,
  placeLine,
  rankModels,
  shareText,
  spellingLine,
  spellingSentence,
  townSentence,
} from "./town";

const places: PlacesJson = {
  id: [101, 202],
  name: ["Makhali", "Leh"],
  state: ["Haryana", "Ladakh"],
  tier: ["village", "town"],
  lat: [29.9423, 34.16],
  lon: [77.1566, 77.58],
};

function model(key: string, label: string): ModelEntry {
  return { key, label } as ModelEntry;
}

describe("townSentence", () => {
  it("gives distance and compass direction only", () => {
    const s = townSentence("Llama-3.1-8B", "Makhali", { km: 451.2, direction: "south-east" });
    expect(s).toBe("Llama-3.1-8B puts Makhali 451 km south-east of where it is.");
    expect(s).not.toMatch(/\d+\.\d+°|lat|lon|°/);
  });

  it("says so when the guess is within a kilometre", () => {
    expect(townSentence("Qwen3-8B", "Leh", { km: 0.3, direction: "north" })).toBe(
      "Qwen3-8B puts Leh less than 1 km from where it is.",
    );
  });

  it("writes thousands the Indian way", () => {
    expect(townSentence("X", "Leh", { km: 1234.4, direction: "west" })).toContain("1,234 km west");
  });
});

describe("spellingSentence", () => {
  it("states the spelling-only miss beside the model's", () => {
    expect(spellingSentence({ km: 856.4, direction: "south" })).toBe(
      "Guessed from the spelling alone: 856 km off.",
    );
  });
});

describe("placeLine", () => {
  it("names the kind of place and its state", () => {
    expect(placeLine(places, 0)).toBe("A village in Haryana");
    expect(placeLine(places, 1)).toBe("A town in Ladakh");
  });
});

describe("rankModels", () => {
  it("orders the models by how far each puts the place, leaving out files not loaded", () => {
    const near = new Float32Array([29.9, 77.2, 0, 0]);
    const far = new Float32Array([25, 80, 0, 0]);
    const ranked = rankModels(
      [model("a", "Far-Base"), model("b", "Near"), model("c", "Missing")],
      { a: far, b: near },
      places,
      0,
    );
    expect(ranked.map((r) => r.key)).toEqual(["b", "a"]);
    expect(ranked[0].label).toBe("Near");
    expect(ranked[1].label).toBe("Far");
    expect(ranked[0].km).toBeLessThan(ranked[1].km);
  });
});

describe("hash", () => {
  it("reads a town and a model back from the link", () => {
    expect(parseHash("#town=202&model=llama31-8b")).toEqual({ town: 202, model: "llama31-8b" });
    expect(parseHash("#model=spelling")).toEqual({ town: null, model: "spelling" });
    expect(parseHash("")).toEqual({ town: null, model: null });
  });

  it("ignores a town that is not a whole number", () => {
    expect(parseHash("#town=12x&model=a")).toEqual({ town: null, model: "a" });
    expect(parseHash("#town=-3")).toEqual({ town: null, model: null });
  });

  it("writes the link that parseHash reads", () => {
    const h = formatHash({ town: 202, model: "qwen3-8b" });
    expect(h).toBe("#town=202&model=qwen3-8b");
    expect(parseHash(h)).toEqual({ town: 202, model: "qwen3-8b" });
  });
});

describe("modelLine", () => {
  const miss = { km: 451.2, direction: "south-east" as const };

  it("is the model's sentence once its dots are in", () => {
    expect(modelLine("Llama-3.1-8B", "Makhali", miss, false)).toBe(townSentence("Llama-3.1-8B", "Makhali", miss));
  });

  it("speaks for spelling only when no model is chosen", () => {
    expect(modelLine(null, "Makhali", miss, false)).toBe("Spelling only puts Makhali 451 km south-east of where it is.");
  });

  it("says the dots did not load instead of loading for good", () => {
    expect(modelLine("Llama-3.1-8B", "Makhali", null, true)).toBe("The dots for Llama-3.1-8B did not load.");
    expect(modelLine(null, "Makhali", null, true)).toBe("The spelling-only dots did not load.");
    expect(modelLine("Llama-3.1-8B", "Makhali", null, false)).toBe("Loading the dots for Llama-3.1-8B…");
  });
});

describe("spellingLine", () => {
  it("is the spelling sentence, or says it could not load, or that it is loading", () => {
    expect(spellingLine({ km: 856, direction: "south" }, false)).toBe("Guessed from the spelling alone: 856 km off.");
    expect(spellingLine(null, true)).toBe("Guessed from the spelling alone: could not load.");
    expect(spellingLine(null, false)).toBe("Guessed from the spelling alone: loading…");
  });
});

describe("exampleNote", () => {
  it("says how the example was picked", () => {
    expect(exampleNote("Puri", "gain")).toContain("half of all places gain more over spelling only than Puri does");
    expect(exampleNote("Puri", "error")).toContain("it puts half of all places nearer their real position than Puri");
    expect(exampleNote("Puri", "spelling")).toContain("spelling only puts half of all places nearer their real position than Puri");
  });
});

describe("failedText", () => {
  it("tells the visitor what to do when the chosen dots did not load", () => {
    expect(failedText("Llama-3.1-8B")).toBe("The dots for Llama-3.1-8B did not load. Reload the page, or pick another model.");
    expect(failedText(null)).toBe("The spelling-only dots did not load. Reload the page, or pick a model.");
  });
});

describe("shareText", () => {
  const guess = { km: 451.2, direction: "south-east" as const };
  const floor = { km: 856.4, direction: "south" as const };

  it("puts spelling only's miss beside the model's in the shared words (rule R3)", () => {
    expect(shareText("Llama-3.1-8B", "Makhali", guess, floor, false)).toBe(
      "Llama-3.1-8B puts Makhali 451 km south-east of where it is. Guessed from the spelling alone: 856 km off.",
    );
  });

  it("says the spelling-only guess could not load rather than leaving it out", () => {
    expect(shareText("Llama-3.1-8B", "Makhali", guess, null, true)).toBe(
      "Llama-3.1-8B puts Makhali 451 km south-east of where it is. Guessed from the spelling alone: could not load.",
    );
  });

  it("shares spelling only's own sentence when spelling only is on show", () => {
    expect(shareText(null, "Makhali", floor, floor, false)).toBe("Spelling only puts Makhali 856 km south of where it is.");
  });

  it("falls back to spelling only's sentence when the model's dots are missing, and to the name when both are", () => {
    expect(shareText("Llama-3.1-8B", "Makhali", null, floor, false)).toBe(
      "Spelling only puts Makhali 856 km south of where it is.",
    );
    expect(shareText("Llama-3.1-8B", "Makhali", null, null, true)).toBe("Makhali");
  });
});

describe("hoverLines", () => {
  const guess = { km: 451.2, direction: "south-east" as const };

  it("gives a lit model dot spelling only's miss on a second line (rule R3)", () => {
    expect(hoverLines(guess, { km: 856.4, direction: "south" }, false, false)).toEqual([
      "451 km south-east of where it is",
      "Spelling alone: 856 km off",
    ]);
  });

  it("says the spelling-only guess could not load, or is loading", () => {
    expect(hoverLines(guess, null, true, false)[1]).toBe("Spelling alone: could not load");
    expect(hoverLines(guess, null, false, false)[1]).toBe("Spelling alone: loading…");
  });

  it("has one line when the lit dots are spelling only's own", () => {
    expect(hoverLines(guess, guess, false, true)).toEqual(["451 km south-east of where it is"]);
  });

  it("reads plainly under a kilometre", () => {
    expect(hoverLines({ km: 0.2, direction: "north" }, { km: 0.3, direction: "east" }, false, false)).toEqual([
      "Less than 1 km from where it is",
      "Spelling alone: less than 1 km off",
    ]);
  });
});

describe("imageWords", () => {
  const guess = { km: 451.2, direction: "south-east" as const };
  const floor = { km: 856.4, direction: "south" as const };

  it("puts spelling only beside the model and keys the gold dots as read from inside it", () => {
    expect(imageWords("Llama-3.1-8B", "Makhali", guess, floor, false)).toEqual({
      says: [
        { text: "Llama-3.1-8B puts Makhali 451 km south-east of where it is.", tone: "ai" },
        { text: "Guessed from the spelling alone: 856 km off.", tone: "spelling" },
      ],
      key: "Read from inside Llama-3.1-8B",
    });
  });

  it("keeps the spelling line when that file failed, saying it could not load", () => {
    const w = imageWords("Llama-3.1-8B", "Makhali", guess, null, true);
    expect(w.says[1]).toEqual({ text: "Guessed from the spelling alone: could not load.", tone: "spelling" });
  });

  it("speaks for spelling only, with its own key, when spelling only is on show", () => {
    expect(imageWords(null, "Makhali", floor, floor, false)).toEqual({
      says: [{ text: "Spelling only puts Makhali 856 km south of where it is.", tone: "spelling" }],
      key: "Guessed from the spelling alone",
    });
  });
});

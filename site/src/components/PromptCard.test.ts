import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { failedText, PromptCard, promptSummary } from "./PromptCard";

const base = {
  name: "Puri",
  where: "Odisha, town",
  modelLabel: "Llama-3.1-8B",
  layers: [700, 600, 520, 457, 470],
  bestLayer: 3,
  devSpelling: 536,
  scaleBest: 433,
  guess: { km: 41.2, direction: "south-west" as const },
  spelling: { km: 120.4, direction: "west" as const },
  centre: { km: 812, direction: "north" as const },
  guessFailed: false,
  spellingFailed: false,
  example: null,
};

function text(props: Parameters<typeof PromptCard>[0]): string {
  return renderToStaticMarkup(createElement(PromptCard, props))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

describe("the prompt card", () => {
  it("shows the prompt the model read, ending in the place name", () => {
    expect(text(base)).toContain("In India, there is a place called Puri");
  });

  it("names the layer the position was read from, with its error beside spelling only on the same places", () => {
    const t = text(base);
    expect(t).toContain("read at layer 3 of 4");
    expect(t).toContain("457 km");
    expect(t).toContain("536 km for spelling only");
  });

  it("leaves every layer's bar visible once the climb ends, with the chosen layer in gold", () => {
    const html = renderToStaticMarkup(createElement(PromptCard, base));
    expect(html.match(/class="pc-bar lit"/g)).toHaveLength(4);
    expect(html.match(/class="pc-bar best"/g)).toHaveLength(1);
    expect(html).not.toContain('class="pc-bar"');
  });

  it("reveals the layer note as one piece when the climb ends, so no sentence starts mid-line", () => {
    const html = renderToStaticMarkup(createElement(PromptCard, base));
    expect(html).toContain('<p class="pc-layer-note" data-shown="true">');
    expect(html).not.toMatch(/class="pc-layer-at"[^>]*data-shown/);
  });

  it("says so when no layer of the model beats spelling only", () => {
    const t = text({ ...base, layers: [700, 600, 560], bestLayer: 2 });
    expect(t).toContain("No layer of this model beats the spelling-only guess on those places");
  });

  it("puts the spelling-only guess beside the model's guess", () => {
    const t = text(base);
    expect(t).toContain("41 km south-west");
    expect(t).toContain("Spelling only");
    expect(t).toContain("120 km west");
  });

  it("describes the dot by distance and direction only, never by coordinates (rule R2)", () => {
    const t = text(base);
    expect(t).toContain("Its dot lands 41 km south-west of its real position");
    expect(t).not.toContain("°");
  });

  it("calls the example a middle case until the visitor picks a place, and says against what", () => {
    expect(text({ ...base, example: "gain" })).toContain(
      "Puri is a middle case: half of all places gain more over spelling only than Puri does, and half gain less.",
    );
    expect(text({ ...base, example: "error", modelLabel: null, layers: [] })).toContain(
      "Puri is a middle case: spelling only puts half of all places nearer their real position than Puri, and half further away.",
    );
    expect(text(base)).not.toContain("middle case");
  });

  it("calls the example the model's middle error when it was picked without spelling only", () => {
    const t = text({ ...base, spelling: null, spellingFailed: true, example: "error" });
    expect(t).toContain(
      "For this model, Puri is a middle case: it puts half of all places nearer their real position than Puri, and half further away.",
    );
    expect(t).not.toContain("gain more");
  });

  it("says a row could not load when its file failed, and keeps Loading only while it is on its way", () => {
    expect(text({ ...base, spelling: null, spellingFailed: true })).toContain("Spelling only Could not load");
    expect(text({ ...base, guess: null, guessFailed: true })).toContain("Llama-3.1-8B Could not load");
    expect(text({ ...base, spelling: null, spellingFailed: true })).not.toContain("Loading");
    expect(text({ ...base, spelling: null })).toContain("Spelling only Loading…");
  });

  it("drops the layers and any talk of a model for spelling only", () => {
    const t = text({ ...base, modelLabel: null, layers: [] });
    expect(t).not.toContain("layer");
    expect(t).not.toContain("model,");
    expect(t).not.toContain("inside the model");
    expect(t).toContain("letters of the name");
    const ex = text({ ...base, modelLabel: null, layers: [], example: "error" });
    expect(ex).not.toContain("this model");
  });

  it("keeps the prompt for a model whose layer curve is missing", () => {
    const t = text({ ...base, layers: [], devSpelling: null });
    expect(t).toContain("In India, there is a place called Puri");
    expect(t).not.toContain("No model");
  });
});

describe("the prompt card's spoken summary", () => {
  it("gives the place, the model's guess and spelling only in one sentence set", () => {
    const s = promptSummary(base);
    expect(s).toContain("Puri, Odisha, town.");
    expect(s).toContain("Llama-3.1-8B, read at layer 3 of 4: 41 km south-west.");
    expect(s).toContain("Spelling only: 120 km west.");
  });

  it("says which guess could not load", () => {
    expect(promptSummary({ ...base, spelling: null, spellingFailed: true })).toContain("Spelling only: Could not load.");
    expect(promptSummary({ ...base, guess: null, guessFailed: true })).toContain(
      "Llama-3.1-8B, read at layer 3 of 4: Could not load.",
    );
  });
});

describe("the card's words when the chosen dots did not load", () => {
  it("names the model and says what to do", () => {
    expect(failedText("Llama-3.1-8B")).toBe(
      "The dots for Llama-3.1-8B did not load. Reload the page, or pick another model.",
    );
    expect(failedText(null)).toBe("The spelling-only dots did not load. Reload the page, or pick a model.");
  });
});

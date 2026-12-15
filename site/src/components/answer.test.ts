import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlacesJson } from "../lib/data";
import { fakeModel } from "../test/model";
import { answerSummary, ExampleAnswer } from "./ExampleAnswer";
import { TownCard } from "./TownCard";

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

const places: PlacesJson = {
  id: [0, 1],
  name: ["Puri", "Balasore"],
  state: ["Odisha", "Odisha"],
  tier: ["town", "city"],
  lat: [19.8135, 21.4942],
  lon: [85.8312, 86.9317],
};
const llama = fakeModel({ key: "m", label: "Llama-3.1-8B" });
const qwen = fakeModel({ key: "q", label: "Qwen3-8B" });
const modelDots = new Float32Array([19.6, 85.5, 21.9, 86.1]);
const qwenDots = new Float32Array([20.6, 86.5, 21.2, 86.4]);
const spellingDots = new Float32Array([20.3, 84.1, 22.4, 85.0]);
const guess = { km: 41.2, direction: "south-west" as const };
const spelling = { km: 120.4, direction: "west" as const };

function noCoordinates(t: string) {
  expect(t).not.toMatch(/°|\d+\.\d{2,}/);
  for (const v of [...places.lat, ...places.lon, ...modelDots, ...spellingDots]) expect(t).not.toContain(v.toFixed(1));
}

describe("the example answer", () => {
  const base = { name: "Puri", modelLabel: "Llama-3.1-8B", guess, spelling, guessFailed: false, spellingFailed: false };

  it("puts the model's miss beside spelling only's, by distance and direction only (rules R2 and R3)", () => {
    const t = text(renderToStaticMarkup(createElement(ExampleAnswer, { ...base, how: "gain" })));
    expect(t).toContain("Llama-3.1-8B puts Puri 41 km south-west of where it is.");
    expect(t).toContain("Guessed from the spelling alone: 120 km off.");
    expect(t).toContain("half of all places gain more over spelling only than Puri does");
    noCoordinates(t);
  });

  it("still answers when the spelling file failed, and says the example is the model's middle error", () => {
    const p = { ...base, spelling: null, spellingFailed: true, how: "error" as const };
    const t = text(renderToStaticMarkup(createElement(ExampleAnswer, p)));
    expect(t).toContain("Guessed from the spelling alone: could not load.");
    expect(t).toContain("it puts half of all places nearer their real position than Puri");
    expect(t).not.toContain("gain more");
    expect(answerSummary(p)).toContain("could not load");
  });

  it("speaks for spelling only when it is the chosen view, with no second line", () => {
    const p = { ...base, modelLabel: null, guess: spelling, how: "spelling" as const };
    const t = text(renderToStaticMarkup(createElement(ExampleAnswer, p)));
    expect(t).toContain("Spelling only puts Puri 120 km west of where it is.");
    expect(t).not.toContain("Guessed from the spelling alone");
  });
});

describe("the town card", () => {
  const props = {
    places,
    row: 0,
    model: llama,
    models: [llama, qwen],
    dots: { m: modelDots, q: qwenDots, spelling: spellingDots } as Record<string, Float32Array | undefined>,
    missing: new Set<string>(),
    onClose: () => {},
    onSaveImage: () => {},
  };

  it("names the town, puts the model beside spelling only, and ranks every loaded model", () => {
    const t = text(renderToStaticMarkup(createElement(TownCard, props)));
    expect(t).toContain("Puri");
    expect(t).toContain("A town in Odisha");
    expect(t).toMatch(/Llama-3\.1-8B puts Puri \d+ km (north|south|east|west)/);
    expect(t).toMatch(/Guessed from the spelling alone: \d+ km off\./);
    expect(t).toContain("Qwen3-8B");
    noCoordinates(t);
  });

  it("says a failed spelling file could not load, instead of loading for good", () => {
    const t = text(
      renderToStaticMarkup(
        createElement(TownCard, { ...props, dots: { m: modelDots }, missing: new Set(["spelling"]) }),
      ),
    );
    expect(t).toContain("Guessed from the spelling alone: could not load.");
    expect(t).not.toContain("Loading the spelling");
  });

  it("holds Save image and Share until the spelling-only dots are in, so neither leaves them out", () => {
    const waiting = renderToStaticMarkup(createElement(TownCard, { ...props, dots: { m: modelDots, q: qwenDots } }));
    expect(waiting).toMatch(/<button[^>]*disabled=""[^>]*>Save image</);
    expect(waiting).toMatch(/<button[^>]*disabled=""[^>]*>Share</);
    const failed = renderToStaticMarkup(
      createElement(TownCard, { ...props, dots: { m: modelDots }, missing: new Set(["spelling"]) }),
    );
    expect(failed).not.toMatch(/disabled=""[^>]*>(Save image|Share)</);
    const ready = renderToStaticMarkup(createElement(TownCard, props));
    expect(ready).not.toMatch(/disabled=""[^>]*>(Save image|Share)</);
  });

  it("holds Save image when the model's own dots did not load", () => {
    const html = renderToStaticMarkup(
      createElement(TownCard, { ...props, dots: { spelling: spellingDots }, missing: new Set(["m"]) }),
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save image</);
  });

  it("speaks for spelling only when no model is chosen", () => {
    const t = text(renderToStaticMarkup(createElement(TownCard, { ...props, model: null })));
    expect(t).toMatch(/Spelling only puts Puri \d+ km/);
    expect(t).not.toContain("Loading the model");
  });
});

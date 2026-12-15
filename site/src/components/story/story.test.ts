import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModelEntry } from "../../lib/data";
import { fakeModel } from "../../test/model";
import { Story } from "./Story";

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

const llama = fakeModel({ key: "a", label: "Llama-3.1-8B" });
const small = fakeModel({
  key: "b",
  label: "Qwen3-1.7B",
  params_b: 1.72,
  median_km: 544,
  gain_km: -54,
  gain_ci_lo: -102,
  gain_ci_hi: -5,
  tiers: [
    { tier: "city", n: 193, median_km: 330, floor_median_km: 586, gain_km: 256, gain_ci_lo: 190, gain_ci_hi: 320 },
    { tier: "town", n: 2454, median_km: 470, floor_median_km: 478, gain_km: 8, gain_ci_lo: -40, gain_ci_hi: 50 },
    { tier: "village", n: 11155, median_km: 560, floor_median_km: 491, gain_km: -69, gain_ci_lo: -118, gain_ci_hi: -15 },
  ],
});

function render(models: ModelEntry[], model: ModelEntry | null): string {
  return renderToStaticMarkup(
    createElement(Story, { models, model, total: 18802, missing: new Set<string>(), onSelect: () => {}, onLookup: () => {} }),
  );
}

/** The text of one screen. */
function screen(html: string, step: string): string {
  return text(html.split(`data-step="${step}"`)[1].split("data-step=")[0]);
}

describe("the story", () => {
  const html = render([llama, small], llama);

  it("tells one finding per screen, in order", () => {
    const steps = [...html.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]);
    expect(steps).toEqual(["model", "spelling", "city", "village", "layers", "size", "lanes", "end"]);
  });

  it("puts the model's median beside the spelling's on its first screen, with the gain's interval", () => {
    const t = screen(html, "model");
    expect(t).toContain("Llama-3.1-8B beats a guess from the spelling alone");
    expect(t).toContain("449 km Read from inside Llama-3.1-8B");
    expect(t).toContain("490 km From the spelling alone");
    expect(t).toContain("13,802 places");
    expect(t).toContain("Gain +41 km (95%: 7 to 77)");
  });

  it("gives each kind of place's numbers beside the spelling's on the same places", () => {
    const city = screen(html, "city");
    expect(city).toContain("Both models beat the spelling on cities");
    expect(city).toContain("255 km Read from inside Llama-3.1-8B");
    expect(city).toContain("586 km From the spelling alone");
    const village = screen(html, "village");
    expect(village).toContain("Neither model beats the spelling on villages");
    expect(village).toContain("496 km Read from inside Llama-3.1-8B");
    expect(village).toContain("491 km From the spelling alone");
    expect(village).toContain("One of the two models does worse.");
  });

  it("says the layer is chosen on other places, and counts the scored places the same way", () => {
    const t = screen(html, "layers");
    expect(t).toContain("never on the places we score");
    expect(t).toContain(
      "On the places we score, one of two models has a lower median error than spelling only, and one of two models beats it by a clear margin.",
    );
  });

  it("names spelling only's median on the lanes' zero line only when every model shares it", () => {
    expect(screen(html, "lanes")).toContain("Spelling only, 490 km");
    const other = fakeModel({ key: "o", label: "Other-2B", floor_median_km: 520 });
    const lanes = screen(render([llama, other], llama), "lanes");
    expect(lanes).not.toContain("Spelling only, 490 km");
    expect(lanes).toContain("449 km vs 490 km");
  });

  it("shows a model's licence note in its lane", () => {
    const noted = fakeModel({ key: "n", label: "Noted-2B", note: "Research use only (Sarvam AI Research License)" });
    const lanes = render([llama, noted], llama).split('data-step="lanes"')[1].split("data-step=")[0];
    const row = lanes.slice(lanes.indexOf("Noted-2B"));
    expect(text(row)).toContain("Research use only");
  });

  it("lets each model's lane put it on show", () => {
    expect(screen(html, "lanes")).toContain("One of two models beats a guess from the spelling alone");
    expect(html).toMatch(/class="gc-pick" aria-pressed="true">Llama-3.1-8B</);
  });

  it("keeps each model's median beside the spelling's in the size chart's table", () => {
    const size = html.split('data-step="size"')[1].split("data-step=")[0];
    expect(size).toContain("<table");
    expect(text(size)).toContain("Qwen3-1.7B 1.7B 544 km 490 km");
  });

  it("ends by sending the reader to look up a town", () => {
    expect(screen(html, "end")).toContain("Look up a town");
  });

  it("draws nothing before a model is loaded", () => {
    expect(render([], null)).toBe("");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import { Credits } from "./components/Credits";
import type { ModelEntry } from "./lib/data";

describe("the credits", () => {
  it("link GeoNames and its licence and say the place set is derived", () => {
    const html = renderToStaticMarkup(createElement(App));
    const footer = html.slice(html.indexOf("<footer"));
    expect(footer).toContain('href="https://www.geonames.org/"');
    expect(footer).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
    expect(footer).toMatch(/derived from/);
  });
});

describe("the Llama credit", () => {
  const model = (key: string): ModelEntry => ({
    key,
    label: key,
    family: "global",
    params_b: 8,
    quant: "4bit",
    note: "",
    best_layer: 3,
    median_km: 450,
    ci_lo: 440,
    ci_hi: 460,
    floor_median_km: 490,
    gain_km: 40,
    gain_ci_lo: 10,
    gain_ci_hi: 70,
    centre_median_km: 870,
    state_centre_median_km: 130,
    layers: [500, 450],
  });

  it("says Built with Llama and links each Llama licence when a Llama model is shown", () => {
    const html = renderToStaticMarkup(
      createElement(Credits, { models: [model("qwen3-8b"), model("llama31-8b"), model("llama32-3b")] }),
    );
    expect(html).toContain("Built with Llama");
    expect(html).toContain("models/llama3_1/LICENSE");
    expect(html).toContain("models/llama3_2/LICENSE");
  });

  it("stays out when no Llama model is shown", () => {
    const html = renderToStaticMarkup(createElement(Credits, { models: [model("qwen3-8b")] }));
    expect(html).not.toContain("Llama");
  });
});

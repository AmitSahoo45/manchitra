import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import type { ModelEntry } from "./lib/data";
import { ModelTable, StateTable } from "./components/ScoreTable";

describe("the dot key", () => {
  it("names the decoded dots as read from inside the AI, with no empty brackets before the data loads", () => {
    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain('<ul class="dot-key"');
    const key = html.split('class="dot-key"')[1].split("</ul>")[0];
    expect(key.match(/<li/g)).toHaveLength(2);
    expect(key).toContain("Where the place really is");
    expect(key).toContain("Read from inside the AI");
    expect(key).not.toContain("()");
  });
});

describe("the page frame", () => {
  const html = renderToStaticMarkup(createElement(App));

  it("keeps one live region for the prompt card, already there while the data loads", () => {
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
  });

  it("puts the theme switch in a page header landmark", () => {
    expect(html).toContain('<header class="topbar"');
  });
});

describe("the score table", () => {
  const model: ModelEntry = {
    key: "m",
    label: "m",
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
  };

  it("says how its ranges are drawn", () => {
    const html = renderToStaticMarkup(createElement(ModelTable, { models: [model] }));
    const caption = html.split("<caption>")[1].split("</caption>")[0].replace(/\s+/g, " ");
    expect(caption).toContain("95% intervals from resampling whole states");
  });

  it("shows the gain with its interval, so a gain whose interval crosses zero does not read as a win", () => {
    const wide = { ...model, gain_km: 17, gain_ci_lo: -17, gain_ci_hi: 54 };
    const html = renderToStaticMarkup(createElement(ModelTable, { models: [wide] }));
    const cells = html.split("<td>");
    const gain = cells[cells.length - 1].split("</td>")[0];
    expect(gain).toContain("17 km");
    expect(gain).toContain("95%: \u221217 to 54");
  });
});

describe("the state table", () => {
  it("says its spelling column is the best spelling decoder in each state", () => {
    const states = { Goa: { m: { n: 40, median_km: 300, floor_median_km: 320, gain_km: 20 } } };
    const html = renderToStaticMarkup(createElement(StateTable, { states, model: "m", label: "m" }));
    const caption = html.split("<caption>")[1].split("</caption>")[0].replace(/\s+/g, " ");
    expect(caption).toContain("best of the three spelling decoders in that state");
  });
});

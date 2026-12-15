import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import type { ModelEntry } from "./lib/data";
import { ModelTable, StateTable } from "./components/ScoreTable";
import storyCss from "./styles/story.css?raw";

describe("the sky's key", () => {
  it("says the gold dots are on their way before the data loads, with no empty brackets", () => {
    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain('class="sky-key"');
    const key = html.split('class="sky-key"')[1].split("</p>")[0];
    expect(key.match(/class="key /g)).toHaveLength(2);
    expect(key).toContain("Loading the dots for the AI");
    expect(key).toContain("Where the places really are");
    expect(key).not.toContain("()");
  });
});

describe("the page frame", () => {
  const html = renderToStaticMarkup(createElement(App));

  it("keeps one live region for the answer, already there while the data loads", () => {
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
  });

  it("opens with the headline that says what this is", () => {
    expect(html.replace(/<[^>]+>/g, "")).toContain("India, as an AI remembers it.");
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

describe("the method panel's toggle", () => {
  const rule = (selector: string) => {
    const at = storyCss.indexOf(`${selector} {`);
    return at < 0 ? "" : storyCss.slice(at, storyCss.indexOf("}", at));
  };

  it("draws its plus as two centred bars, not a font glyph that sits off centre", () => {
    const closed = rule(".method > summary::before");
    expect(closed).toMatch(/content:\s*""/);
    expect(closed.match(/linear-gradient/g)).toHaveLength(2);
  });

  it("draws its minus as one bar when the panel is open", () => {
    const open = rule(".method[open] > summary::before");
    expect(open).not.toMatch(/content:\s*"[^"]/);
    expect(open.match(/linear-gradient/g)).toHaveLength(1);
  });

  it("gives its ring the soft ink, not the faint edge colour", () => {
    expect(rule(".method > summary::before")).toMatch(/border:[^;]*var\(--ink-soft\)/);
  });
});

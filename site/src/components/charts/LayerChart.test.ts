import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModelEntry } from "../../lib/data";
import { LayerChart } from "./LayerChart";

const model = (key: string, layers: number[], best: number): ModelEntry => ({
  key,
  label: key,
  family: "global",
  params_b: 8,
  quant: "bf16",
  note: "",
  best_layer: best,
  median_km: 450,
  ci_lo: 440,
  ci_hi: 460,
  floor_median_km: 490,
  gain_km: 40,
  gain_ci_lo: 10,
  gain_ci_hi: 70,
  centre_median_km: 870,
  state_centre_median_km: 130,
  layers,
  layers_floor_km: 535.7,
});

const models = [model("a", [680, 600, 457, 470], 2), model("b", [690, 640, 560], 2)];

function render(selected: string) {
  return renderToStaticMarkup(createElement(LayerChart, { models, selected }));
}

describe("the layer chart", () => {
  it("draws every model's curve and marks the chosen one", () => {
    const html = render("a");
    expect(html.match(/<path/g)).toHaveLength(2);
    expect(html.match(/class="lc-line sel"/g)).toHaveLength(1);
  });

  it("puts spelling only on the same dev places beside the curve", () => {
    expect(render("a")).toContain("Spelling only, 536 km");
  });

  it("gives spelling only's km above the chart too, so a phone can drop the label inside it", () => {
    const stat = render("a").split('class="lc-stat"')[1].split("</p>")[0];
    expect(stat).toContain("against 536 km for spelling only on the same places");
  });

  it("states the layer the position is read from above the chart, not inside it", () => {
    const html = render("a");
    expect(html).toContain("a: 457 km at layer 2");
    expect(html).not.toContain("lc-best-label");
    expect(html.indexOf('class="lc-stat"')).toBeLessThan(html.indexOf('class="lc-frame"'));
  });

  it("says nothing of a dashed line when spelling only on the dev places is missing", () => {
    const bare = [{ ...models[0], layers_floor_km: null }];
    const html = renderToStaticMarkup(createElement(LayerChart, { models: bare, selected: "a" }));
    expect(html).not.toContain("Dashed");
  });

  it("has a table view of the chosen model's layers beside spelling only", () => {
    const html = render("a");
    const table = html.slice(html.indexOf("<table"));
    expect(table.match(/<tr>/g)).toHaveLength(5); // header and four layers
    expect(table).toContain("536 km");
  });
});

describe("the layer chart's axis", () => {
  it("keeps the last layer's label inside the chart", () => {
    const html = render("a");
    expect(html).toMatch(/class="lc-xtick" data-edge="end"/);
    expect(html).toMatch(/class="lc-xtick" data-edge="start"/);
  });
});

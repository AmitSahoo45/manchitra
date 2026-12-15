import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModelEntry } from "../lib/data";
import { ModelSwitcher } from "./ModelSwitcher";
import { ModelTable } from "./ScoreTable";

const NOTE = "Research use only (Sarvam AI Research License)";

function entry(key: string, note: string, median: number): ModelEntry {
  return {
    key,
    label: key,
    family: "indian",
    params_b: 2.5,
    quant: "bf16",
    note,
    best_layer: 3,
    median_km: median,
    ci_lo: median - 10,
    ci_hi: median + 10,
    floor_median_km: 500,
    gain_km: 500 - median,
    gain_ci_lo: 480 - median,
    gain_ci_hi: 520 - median,
    centre_median_km: 870,
    state_centre_median_km: 130,
    layers: [500, median],
  };
}

// The noted model has the lower median, so the table lists it first.
const models = [entry("plain", "", 450), entry("noted", NOTE, 400)];

describe("a model's licence note", () => {
  it("shows in the switcher beside that model only", () => {
    const html = renderToStaticMarkup(
      createElement(ModelSwitcher, {
        models,
        value: "plain",
        missing: new Set<string>(),
        onChange: () => {},
      }),
    );
    const [plain, noted, spelling] = html.split("<label").slice(1);
    expect(noted).toContain(NOTE);
    expect(plain).not.toContain(NOTE);
    expect(spelling).not.toContain(NOTE);
  });

  it("shows in the score table on that model's row only", () => {
    const html = renderToStaticMarkup(createElement(ModelTable, { models }));
    const [noted, plain] = html.split("<tbody>")[1].split("<tr").slice(1);
    expect(noted).toContain(NOTE);
    expect(plain).not.toContain(NOTE);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fakeModel } from "../../test/model";
import { Layers } from "./Layers";
import { Scorecard } from "./Scorecard";
import { Tiers } from "./Tiers";

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

const win = fakeModel({ key: "a", label: "A-8B-Base" });
const unclear = fakeModel({ key: "b", label: "B-2B", gain_km: 17, gain_ci_lo: -17, gain_ci_hi: 54, median_km: 473 });

describe("the scorecard", () => {
  it("counts only the models whose whole gain interval is above zero in its heading", () => {
    const t = text(renderToStaticMarkup(createElement(Scorecard, { models: [win, unclear] })));
    expect(t).toContain("One of two models beats a guess from the spelling alone");
  });

  it("says none of the models when no interval is wholly above zero", () => {
    const three = [unclear, { ...unclear, key: "u2" }, { ...unclear, key: "u3" }];
    const t = text(renderToStaticMarkup(createElement(Scorecard, { models: three })));
    expect(t).toContain("None of the three models beats a guess from the spelling alone");
  });

  it("names spelling only's median on the zero line only when every model shares it", () => {
    const other = fakeModel({ key: "o", floor_median_km: 520 });
    const t = text(renderToStaticMarkup(createElement(Scorecard, { models: [win, other] })));
    expect(t).not.toContain("Spelling only, 490 km");
    expect(t).toContain("449 km vs 520 km");
  });

  it("puts each model's median beside spelling only on the same places", () => {
    const t = text(renderToStaticMarkup(createElement(Scorecard, { models: [win] })));
    expect(t).toContain("449 km vs 490 km");
    expect(t).toContain("On the same 13,802 held-out places, that guess is off by a median 490 km.");
  });

  it("keeps the numbers as a table too", () => {
    const html = renderToStaticMarkup(createElement(Scorecard, { models: [win] }));
    expect(html).toContain("<details");
    expect(html).toContain("<table");
  });

  it("shows a model's licence note beside its row", () => {
    const noted = fakeModel({ key: "n", note: "Research use only (Sarvam AI Research License)" });
    const html = renderToStaticMarkup(createElement(Scorecard, { models: [noted] }));
    const row = html.slice(html.indexOf('class="gc-row"'));
    expect(row).toContain("Research use only");
  });
});

describe("the tiers", () => {
  it("says every model wins on cities and none on villages when that is what the intervals show", () => {
    const t = text(renderToStaticMarkup(createElement(Tiers, { models: [win, fakeModel({ key: "c" })] })));
    expect(t).toContain("Every model beats spelling on cities. None does on villages.");
  });

  it("counts plainly when the pattern is mixed", () => {
    const loser = fakeModel({
      key: "d",
      tiers: [
        { tier: "city", n: 193, median_km: 600, floor_median_km: 586, gain_km: -14, gain_ci_lo: -60, gain_ci_hi: 30 },
        { tier: "town", n: 2454, median_km: 470, floor_median_km: 478, gain_km: 8, gain_ci_lo: -40, gain_ci_hi: 50 },
        { tier: "village", n: 11155, median_km: 480, floor_median_km: 491, gain_km: 11, gain_ci_lo: 2, gain_ci_hi: 20 },
      ],
    });
    const t = text(renderToStaticMarkup(createElement(Tiers, { models: [win, loser] })));
    expect(t).toContain("Cities: one of two models beats spelling. Villages: one of two.");
  });

  it("gives each tier's spelling-only median beside its panel", () => {
    const t = text(renderToStaticMarkup(createElement(Tiers, { models: [win] })));
    expect(t).toContain("Cities");
    expect(t).toContain("193 places. Spelling only: 586 km");
  });
});

describe("the tiers' words and table", () => {
  it("states what the numbers show and no cause the data cannot show", () => {
    const t = text(renderToStaticMarkup(createElement(Tiers, { models: [win] })));
    expect(t).not.toContain("written about");
  });

  it("keeps every tier's numbers and intervals as a table too", () => {
    const html = renderToStaticMarkup(createElement(Tiers, { models: [win] }));
    expect(html).toContain("<details");
    const table = html.slice(html.indexOf("<table"));
    expect(table).toContain("Villages");
    expect(table).toContain("95%: \u221244 to 35");
    expect(table).toContain("491 km");
  });
});

describe("the layers section", () => {
  it("says what the curves show, counted from the data", () => {
    const flat = fakeModel({ key: "f", layers: [690, 640, 560] });
    const t = text(
      renderToStaticMarkup(
        createElement(Layers, { models: [fakeModel(), flat], selected: "m", onSelect: () => {} }),
      ),
    );
    expect(t).toContain("At their best layer, one of two models beats spelling only on the places that picked it");
    expect(t).toContain("At layer 0, where the name goes in, every model does worse than spelling only.");
  });

  it("names the places behind its count and gives the same kind of count on the places we score", () => {
    // Beats spelling on the places that picked its layer, but not on the places we score.
    const lucky = fakeModel({ key: "q", layers: [690, 600, 516], gain_km: -12, gain_ci_lo: -51, gain_ci_hi: 27 });
    const flat = fakeModel({ key: "f", layers: [690, 640, 560], gain_km: -46, gain_ci_lo: -93, gain_ci_hi: -2 });
    // A lower median than spelling on the places we score, but not by a clear margin.
    const level = fakeModel({ key: "s", layers: [690, 600, 485], gain_km: 17, gain_ci_lo: -17, gain_ci_hi: 54 });
    const t = text(
      renderToStaticMarkup(
        createElement(Layers, { models: [fakeModel(), lucky, flat, level], selected: "m", onSelect: () => {} }),
      ),
    );
    expect(t).toContain("At their best layer, three of four models beat spelling only on the places that picked it");
    expect(t).toContain(
      "On the places we score, two of four models have a lower median error than spelling only, and one of four models beats it by a clear margin.",
    );
    // The counts differ in kind as well as in places: the page gives no single cause for the gap.
    expect(t).not.toContain("flatters");
  });
});

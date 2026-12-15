import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fakeModel } from "../../test/model";
import { TierTable } from "../ScoreTable";
import { layersText } from "./Layers";

const win = fakeModel({ key: "a", label: "A-8B-Base" });

describe("the tier table", () => {
  it("keeps every tier's numbers and intervals beside the spelling's", () => {
    const html = renderToStaticMarkup(createElement(TierTable, { models: [win] }));
    const table = html.slice(html.indexOf("<table"));
    expect(table).toContain("Villages");
    expect(table).toContain("95%: −44 to 35");
    expect(table).toContain("491 km");
  });
});

describe("the layers' words", () => {
  it("say what the curves show, counted from the data", () => {
    const flat = fakeModel({ key: "f", layers: [690, 640, 560] });
    const t = layersText([fakeModel(), flat]);
    expect(t.heading).toBe("At their best layer, one of two models beats spelling only on the places that picked it");
    expect(t.first).toBe("At layer 0, where the name goes in, every model does worse than spelling only.");
  });

  it("name the places behind the count and give the same kind of count on the places we score", () => {
    // Beats spelling on the places that picked its layer, but not on the places we score.
    const lucky = fakeModel({ key: "q", layers: [690, 600, 516], gain_km: -12, gain_ci_lo: -51, gain_ci_hi: 27 });
    const flat = fakeModel({ key: "f", layers: [690, 640, 560], gain_km: -46, gain_ci_lo: -93, gain_ci_hi: -2 });
    // A lower median than spelling on the places we score, but not by a clear margin.
    const level = fakeModel({ key: "s", layers: [690, 600, 485], gain_km: 17, gain_ci_lo: -17, gain_ci_hi: 54 });
    const t = layersText([fakeModel(), lucky, flat, level]);
    expect(t.heading).toBe("At their best layer, three of four models beat spelling only on the places that picked it");
    expect(t.scored).toBe(
      "On the places we score, two of four models have a lower median error than spelling only, and one of four models beats it by a clear margin.",
    );
    // The counts differ in kind as well as in places: the words give no single cause for the gap.
    expect(Object.values(t).join(" ")).not.toContain("flatters");
  });
});

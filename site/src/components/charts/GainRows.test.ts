import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import storyCss from "../../styles/story.css?raw";
import { GainRows, type GainRow } from "./GainRows";

const row = (key: string, value: number, lo: number, hi: number): GainRow => ({
  key,
  label: key,
  value,
  lo,
  hi,
  aside: `${key} aside`,
  tip: [`${key} tip`],
});

function render(rows: GainRow[]) {
  return renderToStaticMarkup(
    createElement(GainRows, {
      rows,
      domain: [-100, 100] as [number, number],
      zeroLabel: "Spelling only, 490 km",
      axisLabel: "Km closer than spelling only",
    }),
  );
}

describe("the gain chart", () => {
  it("draws one row per model with its name and its numbers beside spelling only", () => {
    const html = render([row("a", 40, 10, 70), row("b", -20, -50, 10)]);
    expect(html.match(/class="gc-row"/g)).toHaveLength(2);
    expect(html).toContain("a aside");
    expect(html).toContain("Spelling only, 490 km");
  });

  it("puts zero, the spelling-only line, in the middle of a symmetric domain", () => {
    const html = render([row("a", 40, 10, 70)]);
    expect(html).toContain('class="gc-zero" style="left:50%"');
    expect(html).toContain('class="gc-dot" style="left:70%"');
    expect(html).toContain('class="gc-whisker" style="left:55%;width:30%"');
  });

  it("draws an open dot, and says no clear difference, when the interval crosses zero", () => {
    const html = render([row("b", -20, -50, 10)]);
    expect(html).toContain('class="gc-dot open"');
    expect(html).toContain("No clear difference");
  });

  it("names a clear win as a win", () => {
    expect(render([row("a", 40, 10, 70)])).toContain("Beats spelling only");
  });
});

describe("the gain chart's words", () => {
  it("show each row's gain with its interval as text, not only on hover", () => {
    const html = render([row("a", 40, 10, 70)]);
    const visible = html.replace(/<span class="gc-tip"[\s\S]*?<\/span><\/li>/g, "");
    expect(visible).toContain("+40 km");
    expect(visible).toContain("95%: 10 to 70");
  });
});

describe("the gain chart's axis", () => {
  it("keeps the end labels inside the chart instead of centring them on its edges", () => {
    const html = render([row("a", 40, 10, 70)]);
    expect(html).toMatch(/class="gc-tick" data-edge="start" style="left:0%"/);
    expect(html).toMatch(/class="gc-tick" data-edge="end" style="left:100%"/);
  });
});

describe("the gain chart as a model switch", () => {
  it("makes each name a button that says which model is on show", () => {
    const html = renderToStaticMarkup(
      createElement(GainRows, {
        rows: [row("a", 40, 10, 70), row("b", -20, -50, 10)],
        domain: [-100, 100] as [number, number],
        zeroLabel: "Spelling only, 490 km",
        axisLabel: "Km closer than spelling only",
        selected: "b",
        onSelect: () => {},
      }),
    );
    expect(html.match(/<button type="button" class="gc-pick"/g)).toHaveLength(2);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-pressed="true"[^>]*>b</);
  });

  it("keeps the On show badge out of the button's name", () => {
    const html = renderToStaticMarkup(
      createElement(GainRows, {
        rows: [row("a", 40, 10, 70), row("b", -20, -50, 10)],
        domain: [-100, 100] as [number, number],
        zeroLabel: "Spelling only, 490 km",
        axisLabel: "Km closer than spelling only",
        selected: "b",
        onSelect: () => {},
      }),
    );
    expect(html).toContain('aria-pressed="true">b</button><span class="gc-onshow" aria-hidden="true">On show</span>');
    expect(html.match(/gc-onshow/g)).toHaveLength(1);
    // Text that CSS generates on a button joins its accessible name ("bOn show").
    expect(storyCss).not.toMatch(/\.gc-pick[^{]*::?(after|before)\s*\{[^}]*content:/);
  });

  it("does not offer a model whose dots did not load, and says so", () => {
    const html = renderToStaticMarkup(
      createElement(GainRows, {
        rows: [row("a", 40, 10, 70), row("b", -20, -50, 10)],
        domain: [-100, 100] as [number, number],
        zeroLabel: "Spelling only",
        axisLabel: "Km closer",
        selected: "a",
        onSelect: () => {},
        missing: new Set(["b"]),
      }),
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>b<\/button>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>a<\/button>/);
    expect(html.replace(/<[^>]+>/g, " ")).toContain("Could not load");
  });

  it("stays plain text when nothing can be picked", () => {
    expect(render([row("a", 40, 10, 70)])).not.toContain("<button");
  });
});

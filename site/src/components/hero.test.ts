import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fakeModel } from "../test/model";
import { Credits } from "./Credits";
import { DotKey } from "./DotKey";
import { ModelSwitcher } from "./ModelSwitcher";
import { Hero } from "./sections/Hero";

function text(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("the hero", () => {
  it("names the AI and what we did before anything else", () => {
    const t = text(
      renderToStaticMarkup(
        createElement(Hero, { places: 18802, models: 6, lookup: null, card: null, canvas: null, switcher: null }),
      ),
    );
    expect(t).toContain("Where does AI think your town is?");
    expect(t).toContain("We gave six open-weight AI models the names of 18,802 Indian places");
  });
});

describe("the dot key", () => {
  it("names the blue dots as a guess from the spelling when spelling only is shown", () => {
    const t = text(renderToStaticMarkup(createElement(DotKey, { spelling: true, label: "Spelling only" })));
    expect(t).toContain("Guessed from the spelling alone");
    expect(t).not.toContain("inside the AI");
  });
});

describe("the model chips", () => {
  it("join a model's facts in words, not with middle dots", () => {
    const html = renderToStaticMarkup(
      createElement(ModelSwitcher, {
        models: [fakeModel({ family: "indian", params_b: 24 })],
        value: "m",
        missing: new Set<string>(),
        onChange: () => {},
      }),
    );
    expect(html).toContain("Indian-built, 24B");
    expect(html).not.toContain("·");
  });
});

describe("the font credit", () => {
  it("names the typeface and links its licence, which ships with the site", () => {
    const html = renderToStaticMarkup(createElement(Credits, { models: [] }));
    expect(html).toContain("Anek Latin");
    expect(html).toContain('href="fonts/OFL-anek-latin.txt"');
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Credits } from "./Credits";

describe("the font credit", () => {
  it("names the typeface and links its licence, which ships with the site", () => {
    const html = renderToStaticMarkup(createElement(Credits, { models: [] }));
    expect(html).toContain("Anek Latin");
    expect(html).toContain('href="fonts/OFL-anek-latin.txt"');
  });
});

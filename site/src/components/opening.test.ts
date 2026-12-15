import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import stageCss from "../styles/stage.css?raw";
import { Opening } from "./Opening";

const render = (name: string) =>
  renderToStaticMarkup(
    createElement(Opening, {
      names: [],
      finalName: name,
      animate: false,
      answer: null,
      announce: "",
      lookup: null,
      switcher: null,
      total: 18802,
      models: 7,
    }),
  );

describe("the opening's prompt", () => {
  it("keeps the caret on the same line as the name being typed", () => {
    expect(render("Puri")).toContain(
      '<span class="prompt-name"><span class="prompt-end">Puri<span class="caret"></span></span></span>',
    );
  });

  it("lets a long name wrap between its words, the caret staying with the last one", () => {
    expect(render("Hindustan Paper Corporation Ltd. Township")).toContain(
      '<span class="prompt-name">Hindustan Paper Corporation Ltd. <span class="prompt-end">Township<span class="caret"></span></span></span>',
    );
  });
});

describe("the opening's order", () => {
  it("puts the search and the model picker straight after the prompt, and the answer last", () => {
    const html = renderToStaticMarkup(
      createElement(Opening, {
        names: [],
        finalName: "Puri",
        animate: false,
        answer: createElement("p", null, "THE ANSWER"),
        announce: "",
        lookup: createElement("input"),
        switcher: createElement("p", { className: "picker" }, "THE PICKER"),
        total: 18802,
        models: 7,
      }),
    );
    const at = (s: string) => html.indexOf(s);
    expect(at('class="prompt"')).toBeLessThan(at('class="search-slot"'));
    expect(at('class="search-slot"')).toBeLessThan(at("THE PICKER"));
    expect(at("THE PICKER")).toBeLessThan(at("THE ANSWER"));
  });
});

describe("the opening's motion", () => {
  const rule = (selector: string, css: string) =>
    css.match(new RegExp(`(^|\\n)${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[2] ?? "";
  const reduced = stageCss.split("@media (prefers-reduced-motion: reduce)")[1] ?? "";

  it("stops the caret blinking after a few seconds", () => {
    expect(rule(".caret", stageCss)).toMatch(/animation:\s*caret\s+[\d.]+m?s\s+steps\(1\)\s+4;/);
  });

  it("drops the caret blink and the rise of the answer and the card for reduced motion", () => {
    expect(reduced).toMatch(/\.caret,\s*\.answer,\s*\.town\s*\{\s*animation:\s*none;/);
  });
});

describe("the opening's layout", () => {
  const rule = (selector: string, css: string) =>
    css.match(new RegExp(`(^|\\n)${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`))?.[2] ?? "";

  it("sets the headline on two lines at every width, as the prompt's place below it assumes", () => {
    expect(rule(".title-line", stageCss)).toMatch(/display:\s*block;/);
  });

  it("lets the town card's column shrink and a long town name wrap", () => {
    expect(rule(".town", stageCss)).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(rule(".town-name", stageCss)).toMatch(/overflow-wrap:\s*anywhere;/);
  });
});

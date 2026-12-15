import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

// The page with its data in hand: the loaders are replaced, and the canvas reports the props it
// was given, since a canvas draws nothing in server rendering.
const data = vi.hoisted(() => ({
  places: {
    id: [0, 1, 2, 3, 4],
    name: ["Puri", "Balasore", "Cuttack", "Konark", "Jajpur"],
    state: ["Odisha", "Odisha", "Odisha", "Odisha", "Odisha"],
    tier: ["town", "town", "city", "village", "town"],
    lat: [19.8135, 21.4942, 20.4625, 19.8876, 20.8341],
    lon: [85.8312, 86.9317, 85.883, 86.0945, 86.3326],
  },
  dots: {} as Record<string, Float32Array>,
  missing: new Set<string>(),
}));

vi.mock("./hooks/useSiteData", async () => {
  const { fakeModel } = await import("./test/model");
  const model = fakeModel({ label: "Llama-3.1-8B" });
  return { useSiteData: () => ({ places: data.places, models: [model], states: {}, failed: null }) };
});

vi.mock("./hooks/useDots", () => ({
  useDots: () => ({ dots: data.dots, missing: data.missing }),
}));

vi.mock("./components/Sky", async () => {
  const react = await import("react");
  return {
    Sky: (p: { positions: Float32Array | null; selected: number | null; label: string }) =>
      react.createElement("div", {
        className: "sky-probe",
        "data-dots": p.positions ? "yes" : "no",
        "data-selected": String(p.selected),
        "data-label": p.label,
      }),
  };
});

const model = new Float32Array([19.6, 85.5, 21.9, 86.1, 20.1, 85.2, 20.7, 85.9, 21.3, 85.6]);
const spelling = new Float32Array([20.3, 84.1, 22.4, 85.0, 21.5, 84.4, 19.1, 84.8, 22.0, 84.9]);

/** The page, and the text of its live region and answer, tags removed. */
function render(): { html: string; text: string } {
  const html = renderToStaticMarkup(createElement(App));
  const live = html.split('aria-live="polite">')[1].split("</p>")[0];
  // The answer slot is the last thing in the opening's section.
  const answer = html.split('class="answer-slot">')[1]?.split("</section>")[0] ?? "";
  return { html, text: `${live} ${answer}`.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
}

beforeEach(() => {
  data.dots = {};
  data.missing = new Set();
});

describe("the opening with its data", () => {
  it("lights the sky as soon as the model's dots are in, without waiting for the spelling file", () => {
    data.dots = { m: model };
    const { html } = render();
    expect(html).toContain('data-dots="yes"');
  });

  it("shows no example until the lights are on, so the opening is not cut short", () => {
    data.dots = { m: model, spelling };
    const { html, text } = render();
    expect(html).toContain('data-selected="null"');
    expect(text.trim()).toBe("");
  });

  it("says the model's dots did not load instead of waiting for good", () => {
    data.dots = { spelling };
    data.missing = new Set(["m"]);
    const { html, text } = render();
    expect(html).toContain('data-dots="no"');
    expect(text).toContain("The dots for Llama-3.1-8B did not load. Reload the page, or pick another model.");
  });
});

describe("the sky's key and label", () => {
  const key = (html: string) =>
    (html.split('class="sky-key')[1]?.split("</p>")[0] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const label = (html: string) => html.match(/data-label="([^"]*)"/)?.[1] ?? "";

  it("says the model's dots are on their way, instead of naming the model over lights that are not its own", () => {
    data.dots = { spelling };
    const { html } = render();
    expect(key(html)).toContain("Loading the dots for Llama-3.1-8B");
    expect(key(html)).not.toContain("Read from inside");
    expect(label(html)).toContain("Loading the dots for Llama-3.1-8B");
    expect(label(html)).not.toContain("Gold lights");
  });

  it("says the model's dots did not load when its file failed", () => {
    data.dots = { spelling };
    data.missing = new Set(["m"]);
    const { html } = render();
    expect(key(html)).toContain("The dots for Llama-3.1-8B did not load");
    expect(label(html)).toContain("The dots for Llama-3.1-8B did not load");
  });

  it("reads from inside the model once its dots are in", () => {
    data.dots = { m: model, spelling };
    const { html } = render();
    expect(key(html)).toContain("Read from inside Llama-3.1-8B");
    expect(label(html)).toContain("Gold lights: where Llama-3.1-8B puts them");
  });
});

describe("the footer on the page", () => {
  it("links only to sections the page has", () => {
    data.dots = { m: model, spelling };
    const { html } = render();
    const footer = html.slice(html.indexOf('<footer class="site-footer"'));
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const inPage = [...footer.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(inPage.length).toBeGreaterThan(3);
    for (const id of inPage) expect(ids, `#${id}`).toContain(id);
  });
});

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

vi.mock("./components/DotCanvas", async () => {
  const react = await import("react");
  return {
    DotCanvas: (p: { decoded: Float32Array | null; selected: number | null }) =>
      react.createElement("div", {
        className: "canvas-probe",
        "data-dots": p.decoded ? "yes" : "no",
        "data-selected": String(p.selected),
      }),
  };
});

const model = new Float32Array([19.6, 85.5, 21.9, 86.1, 20.1, 85.2, 20.7, 85.9, 21.3, 85.6]);
const spelling = new Float32Array([20.3, 84.1, 22.4, 85.0, 21.5, 84.4, 19.1, 84.8, 22.0, 84.9]);

function render(): { html: string; card: string } {
  const html = renderToStaticMarkup(createElement(App));
  const live = html.split('aria-live="polite">')[1].split("</p>")[0];
  const card = html.includes('class="prompt-card"')
    ? html.split('class="prompt-card"')[1].split("</section>")[0]
    : "";
  return { html, card: `${live} ${card}`.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
}

beforeEach(() => {
  data.dots = {};
  data.missing = new Set();
});

describe("the hero with its data", () => {
  it("holds the dots back until the example place is known, so the opening bloom runs once", () => {
    data.dots = { m: model };
    const { html } = render();
    expect(html).toContain('data-dots="no"');
    expect(html).toContain('class="prompt-card loading"');
  });

  it("starts the dots and the example together once both files are in", () => {
    data.dots = { m: model, spelling };
    const { html } = render();
    expect(html).toContain('data-dots="yes"');
    expect(html).not.toContain('data-selected="null"');
    expect(html).not.toContain('class="prompt-card loading"');
  });

  it("still fills the card when the spelling file fails, using the model's middle place", () => {
    data.dots = { m: model };
    data.missing = new Set(["spelling"]);
    const { html, card } = render();
    expect(html).toContain('data-dots="yes"');
    expect(html).not.toContain('class="prompt-card loading"');
    expect(card).toMatch(/In India, there is a place called (Puri|Balasore|Cuttack|Konark|Jajpur)/);
    // The place was picked by the model's own median error: the card says that, and says the
    // spelling-only guess could not load instead of loading for good.
    expect(card).toContain("it puts half of all places nearer their real position than");
    expect(card).not.toContain("gain more");
    expect(card).toContain("Spelling only: Could not load.");
    expect(card).not.toContain("Loading");
  });

  it("says the model's dots did not load instead of waiting for good", () => {
    data.dots = { spelling };
    data.missing = new Set(["m"]);
    const { html, card } = render();
    expect(html).not.toContain('class="prompt-card loading"');
    expect(html).not.toContain('aria-busy="true"');
    // Spoken through the live region, and shown in the card's place.
    expect(card).toContain("The dots for Llama-3.1-8B did not load. Reload the page, or pick another model.");
    expect(html.split('class="prompt-card failed"')[1] ?? "").toContain("did not load");
  });

  it("describes every position by distance and direction only, never by coordinates (rule R2)", () => {
    data.dots = { m: model, spelling };
    const { card } = render();
    expect(card).toMatch(/\d+ km (north|south|east|west)/);
    expect(card).not.toMatch(/°|\d+\.\d{2,}/);
    for (const v of [...data.places.lat, ...data.places.lon, ...model, ...spelling]) {
      expect(card).not.toContain(v.toFixed(1));
    }
  });
});

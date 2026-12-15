import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import placesRaw from "../../public/data/places.json?raw";
import type { PlacesJson } from "../lib/data";
import { buildIndex, search } from "../lib/search";
import { LookupBox } from "./LookupBox";

const places = JSON.parse(placesRaw) as PlacesJson;

describe("the look-up box", () => {
  it("offers Bhubaneswar as its example, a place the search finds first", () => {
    const index = buildIndex(places);
    const html = renderToStaticMarkup(createElement(LookupBox, { index, total: places.id.length, onSelect: () => {} }));
    const example = html.match(/placeholder="For example, ([^"]+)"/)?.[1] ?? "";
    expect(example).toBe("Bhubaneswar");
    expect(search(index, example)[0]?.name).toBe("Bhubaneswar");
  });
});

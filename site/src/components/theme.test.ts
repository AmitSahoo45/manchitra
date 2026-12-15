import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "./ThemeToggle";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The value of each checked radio in the markup. */
function checked(html: string): string[] {
  return [...html.matchAll(/<input[^>]*>/g)]
    .filter((m) => m[0].includes('checked=""'))
    .map((m) => /value="(\w+)"/.exec(m[0])?.[1] ?? "");
}

describe("the theme toggle", () => {
  it("falls back to System when the browser blocks storage", () => {
    const blocked = {};
    Object.defineProperty(blocked, "localStorage", {
      get() {
        throw new Error("SecurityError: storage is blocked");
      },
    });
    vi.stubGlobal("window", blocked);
    const html = renderToStaticMarkup(createElement(ThemeToggle));
    expect(checked(html)).toEqual(["system"]);
  });

  it("starts on the stored theme", () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => "dark" } });
    const html = renderToStaticMarkup(createElement(ThemeToggle));
    expect(checked(html)).toEqual(["dark"]);
  });
});

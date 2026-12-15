import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fakeModel } from "../test/model";
import { goTo, SiteFooter } from "./SiteFooter";

const models = [fakeModel({ key: "llama31-8b", label: "Llama-3.1-8B" }), fakeModel({ key: "q", label: "Qwen3-8B-Base" })];
const html = renderToStaticMarkup(createElement(SiteFooter, { places: null, models, total: 18802, onLookup: () => {} }));
const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

describe("the site footer", () => {
  it("carries the name and one line on what the page is, with no accuracy number in it", () => {
    expect(text).toContain("India, as an AI remembers it");
    expect(text).toContain("18,802");
    expect(text).not.toMatch(/\d\s*km\b/);
  });

  it("links one account, on GitHub, and no other site", () => {
    const social = hrefs.filter((h) => /^https?:/.test(h) && !/creativecommons|geonames|github\.com\/(EkType|meta-llama)/.test(h));
    expect(social.every((h) => h.startsWith("https://github.com/AmitSahoo45/manchitra"))).toBe(true);
    expect(html).toMatch(/<a[^>]*href="https:\/\/github\.com\/AmitSahoo45\/manchitra"[^>]*aria-label="[^"]+"/);
    expect(html).not.toMatch(/x\.com|twitter|linkedin|instagram|youtube|tiktok|facebook/i);
  });

  it("names who made it in full, the code's licence, and keeps the place-data credit", () => {
    expect(text).toContain("A project by Amit Kumar Sahoo");
    expect(text).toContain("MIT");
    expect(html).toContain('href="https://www.geonames.org/"');
  });

  it("draws its closing scene as one labelled canvas of the places' dots", () => {
    expect(html).toMatch(/<canvas[^>]*role="img"[^>]*aria-label="[^"]*18,802 places[^"]*"/);
    expect(html).not.toMatch(/<svg[^>]*class="[^"]*scene/);
  });
});

/** A section of the page as goTo sees it, recording what is done to it. */
function section(attrs: Record<string, string> = {}, tabIndex = -1) {
  const calls: string[] = [];
  const el = {
    attrs: { ...attrs },
    tabIndex,
    hasAttribute: (name: string) => name in el.attrs,
    setAttribute: (name: string, value: string) => {
      el.attrs[name] = value;
    },
    focus: (options?: FocusOptions) => calls.push(`focus ${JSON.stringify(options)}`),
    scrollIntoView: (options?: ScrollIntoViewOptions) => calls.push(`scroll ${options?.behavior}`),
  };
  return { el, calls, target: el as unknown as HTMLElement };
}

describe("the footer's links to the page's own sections", () => {
  it("move keyboard focus to the section they scroll to, so the next Tab starts there", () => {
    const { el, calls, target } = section();
    goTo(target, true);
    expect(el.attrs.tabindex).toBe("-1");
    expect(calls).toEqual(['focus {"preventScroll":true}', "scroll smooth"]);
  });

  it("scroll at once under reduced motion, and leave a section's own tab order alone", () => {
    const own = section({ tabindex: "0" }, 0);
    goTo(own.target, false);
    expect(own.el.attrs.tabindex).toBe("0");
    expect(own.calls).toEqual(['focus {"preventScroll":true}', "scroll auto"]);
    const button = section({}, 0);
    goTo(button.target, false);
    expect(button.el.attrs).toEqual({});
  });
});

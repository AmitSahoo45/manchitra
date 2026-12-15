import type { MouseEvent } from "react";
import type { ModelEntry, PlacesJson } from "../lib/data";
import { capitalise, countWord } from "../lib/labels";
import { Credits } from "./Credits";
import { FooterSky } from "./FooterSky";

const REPO = "https://github.com/AmitSahoo45/manchitra";

interface Props {
  places: PlacesJson | null;
  models: ModelEntry[];
  total: number;
  /** Puts the town search in front of the visitor (App). */
  onLookup: () => void;
}

interface FooterLink {
  label: string;
  href: string;
  /** The id of a closed <details> to open before scrolling to `href`. */
  open?: string;
  lookup?: boolean;
}

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: "Explore",
    links: [
      { label: "Look up a town", href: "#opening-title", lookup: true },
      { label: "The findings", href: "#story-model" },
      { label: "Every number", href: "#numbers-title", open: "method" },
    ],
  },
  {
    title: "About",
    links: [
      { label: "How we tested", href: "#method", open: "method" },
      { label: "What this is not", href: "#limits-title" },
      { label: "Credits and licences", href: "#credits" },
    ],
  },
  {
    title: "Code",
    links: [
      { label: "Code on GitHub", href: REPO },
      { label: "MIT licence", href: `${REPO}/blob/main/LICENSE` },
      { label: "Font licence", href: "fonts/OFL-anek-latin.txt" },
    ],
  },
];

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Takes the reader, and keyboard focus, to a section of the page, so the next Tab starts there
 * (the link's own jump is cancelled, to keep the address as it is). A section that cannot take
 * focus is given tabindex -1, which keeps it out of the tab order.
 */
export function goTo(target: HTMLElement, smooth: boolean): void {
  if (!target.hasAttribute("tabindex") && target.tabIndex < 0) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
}

/**
 * The page's footer: the name and one line on what the page is, a GitHub link, three columns of
 * links to the page's own sections and the code, the credits, then a closing scene of the places'
 * own lights that fades up into the night (components/FooterSky.tsx). Dots only (rule R1).
 */
export function SiteFooter({ places, models, total, onLookup }: Props) {
  const count = models.length ? `${capitalise(countWord(models.length))} open-weight AI models` : "Open-weight AI models";

  function follow(e: MouseEvent<HTMLAnchorElement>, link: FooterLink) {
    if (!link.href.startsWith("#")) return;
    e.preventDefault();
    if (link.lookup) {
      onLookup();
      return;
    }
    if (link.open) {
      const d = document.getElementById(link.open);
      if (d instanceof HTMLDetailsElement) d.open = true;
    }
    const target = document.getElementById(link.href.slice(1));
    if (target) goTo(target, !reducedMotion());
  }

  return (
    <footer className="site-footer">
      <div className="footer-top">
        <div className="footer-brand">
          <p className="footer-name">
            <svg className="footer-glyph" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
              <line className="glyph-pull" x1="14.2" y1="17.8" x2="20.6" y2="11.4" />
              <circle className="glyph-real" cx="11" cy="21" r="4.6" />
              <circle className="glyph-guess" cx="23" cy="9" r="4.4" />
            </svg>
            India, as an AI remembers it
          </p>
          <p className="footer-about">
            {count}, read from the inside: where each one puts {total.toLocaleString("en-IN")} Indian
            places, beside a guess made from the spelling alone.
          </p>
          <p className="footer-social">
            <a className="footer-icon" href={REPO} aria-label="manchitra on GitHub">
              <svg viewBox="0 0 16 16" width="20" height="20" aria-hidden="true">
                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
              </svg>
            </a>
          </p>
        </div>
        <nav className="footer-columns" aria-label="Footer">
          {COLUMNS.map((col) => (
            <div key={col.title} className="footer-column">
              <h2 className="footer-title">{col.title}</h2>
              <ul>
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a href={link.href} onClick={(e) => follow(e, link)}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <Credits models={models} />
      <div className="footer-bottom">
        <p>A project by Amit Kumar Sahoo</p>
        <p>© 2026. Code under the MIT licence.</p>
      </div>
      <div className="footer-sky">
        <FooterSky places={places} total={total} />
        <p className="footer-sky-note" aria-hidden="true">
          Every place, where it really is
        </p>
      </div>
    </footer>
  );
}

import type { ReactNode } from "react";
import { countWord } from "../../lib/labels";

interface Props {
  places: number;
  models: number;
  lookup: ReactNode;
  card: ReactNode;
  canvas: ReactNode;
  switcher: ReactNode;
}

/**
 * The first screen: the question, what we did in two sentences, the dots, and the prompt card
 * that shows a name going into the model and a dot coming out. Two columns on wide screens; on
 * phones the columns open up so the dots come straight after the question (hero.css).
 */
export function Hero({ places, models, lookup, card, canvas, switcher }: Props) {
  const count = places ? places.toLocaleString("en-IN") : "thousands of";
  const who = models ? `${countWord(models)} open-weight AI models` : "open-weight AI models";
  return (
    <header className="hero">
      <div className="hero-col hero-left">
        <div className="hero-title">
          <h1>Where does AI think your town is?</h1>
          <p className="lede">
            We gave {who} the names of {count} Indian places and asked them nothing. Then we read
            the numbers inside each model and trained a small decoder to turn them into a
            position. Each gold dot is where those numbers put a place.
          </p>
        </div>
        <div className="hero-lookup">{lookup}</div>
        <div className="hero-card">{card}</div>
      </div>
      <div className="hero-col hero-right">
        <div className="hero-canvas">{canvas}</div>
        <div className="hero-switch">{switcher}</div>
      </div>
    </header>
  );
}

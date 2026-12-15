import type { ReactNode } from "react";
import { useTyping } from "../hooks/useTyping";

interface Props {
  /** Names the prompt types and clears before it settles on `finalName`. */
  names: string[];
  /** The place the prompt ends on; also said to screen readers (the typing is hidden from them). */
  finalName: string | null;
  /** False for reduced motion: the prompt shows `finalName` at once. */
  animate: boolean;
  /** A town's card is open: the lede steps aside to make room. */
  townOpen?: boolean;
  answer: ReactNode;
  /** The answer in words, for screen readers: the page's one live region. */
  announce: string;
  lookup: ReactNode;
  switcher: ReactNode;
  total: number;
  models: number;
}

/**
 * The prompt, typed a letter at a time. Its own component, so each letter re-renders this line
 * alone and not the page under it.
 */
function Prompt({ names, last, animate }: { names: string[]; last: string | null; animate: boolean }) {
  const typed = useTyping(names, last, animate);
  // The caret stays with the last word; a long name still wraps between its words.
  const cut = typed.lastIndexOf(" ") + 1;
  return (
    <p className="prompt" aria-hidden="true">
      <span className="prompt-fixed">In India, there is a place called</span>{" "}
      <span className="prompt-name">
        {typed.slice(0, cut)}
        <span className="prompt-end">
          {typed.slice(cut)}
          <span className="caret" />
        </span>
      </span>
    </p>
  );
}

/**
 * The first screen: what this is, the question we asked, the town search and model picker, then
 * one answer (or the picked town's card) under them, like results under a search box.
 */
export function Opening({
  names,
  finalName,
  animate,
  townOpen = false,
  answer,
  announce,
  lookup,
  switcher,
  total,
  models,
}: Props) {
  return (
    <section className={townOpen ? "opening town-open" : "opening"} data-step="opening" aria-labelledby="opening-title">
      <h1 id="opening-title" className="opening-title">
        <span className="title-line">India, as an AI</span> <span className="title-line">remembers it.</span>
      </h1>
      <p className="opening-lede">
        {models} AI models, {total.toLocaleString("en-IN")} Indian places. Each gold light is a place,
        drawn where the model's insides put it.
      </p>
      <Prompt names={names} last={finalName} animate={animate} />
      {finalName && <p className="visually-hidden">We gave each model the sentence: In India, there is a place called {finalName}.</p>}
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
      <div className="search-slot">{lookup}</div>
      {switcher}
      <div className="answer-slot">{answer}</div>
    </section>
  );
}

import { exampleNote, modelLine, spellingLine, type Miss } from "../lib/town";

export interface ExampleAnswerProps {
  name: string;
  /** The model's short name; null when spelling only is the chosen view. */
  modelLabel: string | null;
  /** The chosen view's miss: the model's, or spelling only's when `modelLabel` is null. */
  guess: Miss | null;
  guessFailed: boolean;
  spelling: Miss | null;
  spellingFailed: boolean;
  how: "gain" | "error" | "spelling";
}

/** The answer as sentences, for the page's live region. */
export function answerSummary(p: ExampleAnswerProps): string {
  const first = modelLine(p.modelLabel, p.name, p.guess, p.guessFailed);
  return p.modelLabel === null ? first : `${first} ${spellingLine(p.spelling, p.spellingFailed)}`;
}

/**
 * The opening's answer for its own example place: the chosen model's miss beside spelling only's
 * (rule R3), in distance and direction only (rule R2), and how the example was picked.
 */
export function ExampleAnswer(p: ExampleAnswerProps) {
  return (
    <div className="answer">
      <p className="answer-line">
        <span className={p.modelLabel === null ? "key key-spelling" : "key key-ai"} aria-hidden="true" />
        {modelLine(p.modelLabel, p.name, p.guess, p.guessFailed)}
      </p>
      {p.modelLabel !== null && (
        <p className="answer-line">
          <span className="key key-spelling" aria-hidden="true" />
          {spellingLine(p.spelling, p.spellingFailed)}
        </p>
      )}
      <p className="answer-note">{exampleNote(p.name, p.how)}</p>
    </div>
  );
}

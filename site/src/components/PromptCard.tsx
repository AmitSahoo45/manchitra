import { useTimeline } from "../hooks/useTimeline";
import { describeError, describeShort, type Direction } from "../lib/describe";
import { km } from "../lib/labels";
import { layerStrength } from "../lib/layers";

interface Err {
  km: number;
  direction: Direction;
}

export interface PromptCardProps {
  name: string;
  /** State and tier, for example "Odisha, town". */
  where: string;
  /** The model's name; null for spelling only, which reads no model. */
  modelLabel: string | null;
  /** Median error at each layer on the dev places; empty for spelling only. */
  layers: (number | null)[];
  bestLayer: number;
  /** Spelling only on the same dev places as `layers`. */
  devSpelling: number | null;
  /** The lowest dev error of any layer of any model: one bar scale for every model. */
  scaleBest: number | null;
  guess: Err | null;
  spelling: Err | null;
  centre: Err | null;
  /** The file behind `guess`, or behind `spelling`, did not load: its row says so for good. */
  guessFailed: boolean;
  spellingFailed: boolean;
  /**
   * How the page picked its own example, before the visitor picks a place: the median gain over
   * spelling only, or the median error (spelling only's own dots, or a model's when the
   * spelling file failed). Null once the visitor picks a place.
   */
  example: "gain" | "error" | null;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function short(e: Err | null, failed = false): string {
  return e ? describeShort(e.km, e.direction) : failed ? "Could not load" : "Loading…";
}

/** What stands in the card's place when the chosen dots did not load; null for spelling only. */
export function failedText(modelLabel: string | null): string {
  return modelLabel === null
    ? "The spelling-only dots did not load. Reload the page, or pick a model."
    : `The dots for ${modelLabel} did not load. Reload the page, or pick another model.`;
}

/** The card's content as sentences, for the page's live region (the card itself is drawn). */
export function promptSummary(p: PromptCardProps): string {
  const last = p.layers.length - 1;
  const model =
    p.modelLabel === null
      ? ""
      : p.layers.length > 0
        ? `${p.modelLabel}, read at layer ${p.bestLayer} of ${last}: ${short(p.guess, p.guessFailed)}.`
        : `${p.modelLabel}: ${short(p.guess, p.guessFailed)}.`;
  return [
    `${p.name}, ${p.where}.`,
    model,
    `Spelling only: ${short(p.spelling, p.spellingFailed)}.`,
    p.centre ? `The middle of all places: ${short(p.centre)}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * The hero's explainer: the prompt the model read, its layers lighting up to the one the position
 * was read from, and where that puts the place, beside the spelling-only guess (rule R3). Words
 * for a position are distance and direction only (rule R2).
 */
export function PromptCard(props: PromptCardProps) {
  const { name, modelLabel, layers, bestLayer, devSpelling } = props;
  const reads = modelLabel !== null;
  const bars = reads && layers.length > 0 && devSpelling !== null;
  const t = useTimeline(`${name}|${modelLabel ?? ""}`, "--ticker");
  const typed = name.slice(0, Math.ceil(name.length * clamp01(t / 0.22)));
  const climb = clamp01((t - 0.22) / 0.56);
  const lit = Math.round(bestLayer * climb);
  const shown = clamp01((t - 0.8) / 0.2);
  const strength = bars ? layerStrength(layers, devSpelling, props.scaleBest) : [];
  const last = layers.length - 1;
  const bestKm = layers[bestLayer] ?? null;
  const beats = bestKm !== null && devSpelling !== null && bestKm < devSpelling;
  const centre = props.centre ? short(props.centre) : null;
  const sentence = props.guess
    ? `Its dot lands ${describeError(props.guess.km, props.guess.direction)}.`
    : "";

  return (
    <section className="prompt-card" aria-labelledby="prompt-card-title">
      <h2 id="prompt-card-title" className="visually-hidden">
        {reads ? "One place, read from inside the model" : "One place, guessed from its spelling"}
      </h2>
      <div aria-hidden="true">
        {reads ? (
          <p className="pc-prompt">
            <span className="pc-prompt-text">In India, there is a place called</span>{" "}
            <span className="pc-name">{typed}</span>
            <span className="pc-caret" data-done={t >= 0.22 || undefined} />
          </p>
        ) : (
          <p className="pc-prompt">
            <span className="pc-prompt-text">No AI here. A guess from the letters of the name alone:</span>{" "}
            <span className="pc-name pc-name-spelling">{typed}</span>
          </p>
        )}
        <p className="pc-where">{props.where}</p>

        {bars && (
          <div className="pc-layers">
            <div className="pc-bars">
              {strength.map((h, i) => (
                <span
                  key={i}
                  className={
                    climb >= 1
                      ? i === bestLayer
                        ? "pc-bar best"
                        : "pc-bar lit"
                      : i <= lit && t > 0.22
                        ? "pc-bar lit"
                        : "pc-bar"
                  }
                  style={{ height: `${Math.round(h * 100)}%` }}
                />
              ))}
            </div>
            <p className="pc-layer-note" data-shown={climb >= 1 || undefined}>
              <span className="pc-layer-at">
                {modelLabel}, read at layer {bestLayer} of {last}
                {bestKm !== null && devSpelling !== null
                  ? `: ${km(bestKm)} on the places used to choose the layer, against ${km(devSpelling)} for spelling only.`
                  : "."}
              </span>{" "}
              Each bar is one layer, on one scale for all models.{" "}
              {beats
                ? "A taller bar beats the spelling-only guess by more."
                : "No layer of this model beats the spelling-only guess on those places, so every bar stays low."}
            </p>
          </div>
        )}

        <div className="pc-readout" style={{ opacity: shown }}>
          <p className="pc-sentence">{sentence}</p>
          <dl className="pc-compare">
            {reads && (
              <div className="pc-row pc-row-model">
                <dt>{modelLabel}</dt>
                <dd>{short(props.guess, props.guessFailed)}</dd>
              </div>
            )}
            <div className="pc-row pc-row-spelling">
              <dt>Spelling only</dt>
              <dd>{short(props.spelling, props.spellingFailed)}</dd>
            </div>
            {centre && (
              <div className="pc-row">
                <dt>The middle of all places</dt>
                <dd>{centre}</dd>
              </div>
            )}
          </dl>
        </div>
        {props.example && (
          <p className="pc-example">
            {!reads
              ? `This is an example. ${name} is a middle case: spelling only puts half of all places nearer their real position than ${name}, and half further away.`
              : props.example === "gain"
                ? `This is an example. For this model, ${name} is a middle case: half of all places gain more over spelling only than ${name} does, and half gain less.`
                : `This is an example. For this model, ${name} is a middle case: it puts half of all places nearer their real position than ${name}, and half further away.`}{" "}
            Type a place above to see yours.
          </p>
        )}
      </div>
    </section>
  );
}

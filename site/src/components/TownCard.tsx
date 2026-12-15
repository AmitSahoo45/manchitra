import { useState } from "react";
import { SPELLING, type ModelEntry, type PlacesJson } from "../lib/data";
import { errorAt } from "../lib/describe";
import { shortName } from "../lib/labels";
import { formatHash, modelLine, placeLine, rankModels, shareText, spellingLine, type Miss } from "../lib/town";

interface Props {
  places: PlacesJson;
  row: number;
  model: ModelEntry | null;
  models: ModelEntry[];
  dots: Record<string, Float32Array | undefined>;
  missing: ReadonlySet<string>;
  onClose: () => void;
  onSaveImage: () => void;
}

function km(m: Miss): string {
  return `${Math.round(m.km).toLocaleString("en-IN")} km`;
}

/** One town: the chosen model's miss beside spelling only's, every model ranked, and sharing. */
export function TownCard({ places, row, model, models, dots, missing, onClose, onSaveImage }: Props) {
  const [copied, setCopied] = useState(false);
  const name = places.name[row];
  const label = model ? shortName(model.label) : null;
  const guess = model ? errorAt(places, dots[model.key], row) : null;
  const spelling = errorAt(places, dots[SPELLING], row);
  const spellingFailed = missing.has(SPELLING);
  const ranked = rankModels(models, dots, places, row);
  const pending = models.filter((m) => !dots[m.key] && !missing.has(m.key)).length;
  // Save image and Share wait for the spelling-only dots, so neither goes out without them (R3).
  const waiting = model !== null && !spelling && !spellingFailed;
  const noImage = waiting || !(model ? guess : spelling);
  const scale = Math.max(1, ...ranked.map((r) => r.km), spelling?.km ?? 0);
  const link = () => `${location.origin}${location.pathname}${formatHash({ town: places.id[row], model: model?.key ?? null })}`;

  async function share() {
    const text = shareText(label, name, model ? guess : spelling, spelling, spellingFailed);
    if (navigator.share) {
      try {
        await navigator.share({ title: "India, as an AI remembers it", text, url: link() });
        return;
      } catch {
        // Closed without sharing: nothing to do.
        return;
      }
    }
    await copy();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className="town" aria-labelledby="town-name">
      <button type="button" className="town-close" onClick={onClose} aria-label="Back to the example">
        Back
      </button>
      <h2 id="town-name" className="town-name">
        {name}
      </h2>
      <p className="town-where">{placeLine(places, row)}</p>
      <p className="town-line">
        <span className={model ? "key key-ai" : "key key-spelling"} aria-hidden="true" />
        {model
          ? modelLine(label, name, guess, missing.has(model.key))
          : modelLine(null, name, spelling, spellingFailed)}
      </p>
      {model && (
        <p className="town-line">
          <span className="key key-spelling" aria-hidden="true" />
          {spellingLine(spelling, spellingFailed)}
        </p>
      )}
      <h3 className="rank-title">Every model, for {name}</h3>
      <ol className="rank">
        {ranked.map((r) => (
          <li key={r.key} className={model?.key === r.key ? "rank-row current" : "rank-row"}>
            <span className="rank-name">{r.label}</span>
            <span className="rank-km">{km(r)}</span>
            <span className="rank-track" aria-hidden="true">
              <span className="rank-dot" style={{ left: `${(r.km / scale) * 100}%` }} />
              {spelling && <span className="rank-floor" style={{ left: `${(spelling.km / scale) * 100}%` }} />}
            </span>
          </li>
        ))}
      </ol>
      <p className="rank-note">
        {pending > 0 ? `Loading ${pending} more model${pending === 1 ? "" : "s"}… ` : ""}
        <span className="key key-floor" aria-hidden="true" /> Blue mark: spelling only,{" "}
        {spelling ? km(spelling) : spellingFailed ? "could not load" : "loading…"}.
      </p>
      <div className="town-actions">
        <button type="button" className="button primary" onClick={onSaveImage} disabled={noImage}>
          Save image
        </button>
        <button type="button" className="button" onClick={share} disabled={waiting}>
          Share
        </button>
        <button type="button" className="button" onClick={copy}>
          {copied ? "Link copied" : "Copy link"}
        </button>
      </div>
    </article>
  );
}

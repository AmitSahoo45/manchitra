// Words and links for one town: the model's miss beside spelling only's (rules R2 and R3), all
// models ranked for it, and the link that reopens it.
import type { ModelEntry, PlacesJson } from "./data";
import { errorAt, type Direction } from "./describe";
import { shortName } from "./labels";

export interface Miss {
  km: number;
  direction: Direction;
}

function kmText(km: number): string {
  return `${Math.round(km).toLocaleString("en-IN")} km`;
}

/** "Llama-3.1-8B puts Makhali 451 km south-east of where it is." Distance and direction only. */
export function townSentence(modelLabel: string, name: string, miss: Miss): string {
  if (miss.km < 0.5) return `${modelLabel} puts ${name} less than 1 km from where it is.`;
  return `${modelLabel} puts ${name} ${kmText(miss.km)} ${miss.direction} of where it is.`;
}

export function spellingSentence(miss: Miss): string {
  if (miss.km < 0.5) return "Guessed from the spelling alone: less than 1 km off.";
  return `Guessed from the spelling alone: ${kmText(miss.km)} off.`;
}

/**
 * The first line for a town: the chosen model's sentence, or spelling only's when no model is
 * chosen (`modelLabel` null); a failed file says so for good instead of loading for ever.
 */
export function modelLine(modelLabel: string | null, name: string, miss: Miss | null, failed: boolean): string {
  if (modelLabel === null) {
    if (miss) return townSentence("Spelling only", name, miss);
    return failed ? "The spelling-only dots did not load." : "Loading the spelling-only dots…";
  }
  if (miss) return townSentence(modelLabel, name, miss);
  return failed ? `The dots for ${modelLabel} did not load.` : `Loading the dots for ${modelLabel}…`;
}

/** The spelling-only line beside a model's (rule R3). */
export function spellingLine(miss: Miss | null, failed: boolean): string {
  if (miss) return spellingSentence(miss);
  return failed ? "Guessed from the spelling alone: could not load." : "Guessed from the spelling alone: loading…";
}

/**
 * The words that go with a shared town: the model's miss and spelling only's beside it (rule R3),
 * spelling only's own sentence when it is on show or the model's dots are missing, else the name.
 */
export function shareText(
  modelLabel: string | null,
  name: string,
  guess: Miss | null,
  spelling: Miss | null,
  spellingFailed: boolean,
): string {
  if (modelLabel !== null && guess) return `${townSentence(modelLabel, name, guess)} ${spellingLine(spelling, spellingFailed)}`;
  const own = modelLabel === null ? guess : spelling;
  return own ? townSentence("Spelling only", name, own) : name;
}

/** The sky's hover label: the lit dot's miss, and spelling only's beside a model's (rule R3). */
export function hoverLines(guess: Miss, spelling: Miss | null, spellingFailed: boolean, showsSpelling: boolean): string[] {
  const first = guess.km < 0.5 ? "Less than 1 km from where it is" : `${kmText(guess.km)} ${guess.direction} of where it is`;
  if (showsSpelling) return [first];
  const floor = spelling
    ? spelling.km < 0.5
      ? "less than 1 km off"
      : `${kmText(spelling.km)} off`
    : spellingFailed
      ? "could not load"
      : "loading…";
  return [first, `Spelling alone: ${floor}`];
}

export interface ImageWords {
  says: { text: string; tone: "ai" | "spelling" }[];
  key: string;
}

/**
 * The sentences on a saved image and the key for its lit dots: the model's miss beside spelling
 * only's (rule R3), or spelling only's alone when it is on show (`modelLabel` null).
 */
export function imageWords(
  modelLabel: string | null,
  name: string,
  guess: Miss,
  spelling: Miss | null,
  spellingFailed: boolean,
): ImageWords {
  if (modelLabel === null) {
    return { says: [{ text: townSentence("Spelling only", name, guess), tone: "spelling" }], key: "Guessed from the spelling alone" };
  }
  return {
    says: [
      { text: townSentence(modelLabel, name, guess), tone: "ai" },
      { text: spellingLine(spelling, spellingFailed), tone: "spelling" },
    ],
    key: `Read from inside ${modelLabel}`,
  };
}

/**
 * How the page picked its own example: the median gain over spelling only, the model's median
 * error (when the spelling file failed), or spelling only's median error (spelling only shown).
 */
export function exampleNote(name: string, how: "gain" | "error" | "spelling"): string {
  if (how === "spelling") {
    return `A middle case: spelling only puts half of all places nearer their real position than ${name}, and half further away.`;
  }
  if (how === "gain") {
    return `A middle case for this model: half of all places gain more over spelling only than ${name} does, and half gain less.`;
  }
  return `A middle case for this model: it puts half of all places nearer their real position than ${name}, and half further away.`;
}

/** What stands in the answer's place when the chosen dots did not load; null for spelling only. */
export function failedText(modelLabel: string | null): string {
  return modelLabel === null
    ? "The spelling-only dots did not load. Reload the page, or pick a model."
    : `The dots for ${modelLabel} did not load. Reload the page, or pick another model.`;
}

export function placeLine(places: PlacesJson, row: number): string {
  const tier = places.tier[row];
  return `A ${tier} in ${places.state[row]}`;
}

export interface Ranked extends Miss {
  key: string;
  label: string;
}

/** Every model whose dots are loaded, nearest guess first. */
export function rankModels(
  models: ModelEntry[],
  dots: Record<string, Float32Array | undefined>,
  places: PlacesJson,
  row: number,
): Ranked[] {
  const out: Ranked[] = [];
  for (const m of models) {
    const e = errorAt(places, dots[m.key], row);
    if (e) out.push({ key: m.key, label: shortName(m.label), ...e });
  }
  return out.sort((a, b) => a.km - b.km);
}

export interface Link {
  town: number | null;
  model: string | null;
}

/** "#town=<place id>&model=<key>": a town given by its place id, which outlives a data rebuild. */
export function parseHash(hash: string): Link {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const t = q.get("town");
  const town = t !== null && /^\d+$/.test(t) ? Number(t) : null;
  const model = q.get("model");
  return { town, model: model && /^[\w.-]+$/.test(model) ? model : null };
}

export function formatHash(link: Link): string {
  const q = new URLSearchParams();
  if (link.town !== null) q.set("town", String(link.town));
  if (link.model) q.set("model", link.model);
  const s = q.toString();
  return s ? `#${s}` : "";
}

// Words for models and tiers, shared by the switcher, the charts and the tables.

/** The model name without a "-Base" suffix or the release date after it. */
export function shortName(label: string): string {
  return label.replace(/-Base(-\d+)?$/, "");
}

export function sizeText(paramsB: number): string {
  return `${paramsB < 10 ? paramsB.toFixed(1) : Math.round(paramsB)}B`;
}

export type Verdict = "better" | "worse" | "unclear";

/** Better or worse than spelling only only when the gain's whole 95% interval is on one side of 0. */
export function verdict(lo: number | null, hi: number | null): Verdict {
  if (lo === null || hi === null) return "unclear";
  if (lo > 0) return "better";
  if (hi < 0) return "worse";
  return "unclear";
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  better: "Beats spelling only",
  worse: "Worse than spelling only",
  unclear: "No clear difference",
};

const PLURAL: Record<string, string> = { city: "Cities", town: "Towns", village: "Villages" };

export function tierPlural(tier: string): string {
  return PLURAL[tier] ?? tier;
}

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function countWord(n: number): string {
  return WORDS[n] ?? n.toLocaleString("en-IN");
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function km(v: number | null): string {
  return v === null ? "–" : `${Math.round(v).toLocaleString("en-IN")} km`;
}

/** A gain in km with its sign: "+41 km", "−12 km". */
export function signedKm(v: number | null): string {
  if (v === null) return "–";
  const r = Math.round(v);
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toLocaleString("en-IN")} km`;
}

/** A whole number with a true minus sign, as on the chart axes. */
function signed(v: number): string {
  const r = Math.round(v) || 0; // no "-0"
  return r < 0 ? `\u2212${Math.abs(r).toLocaleString("en-IN")}` : r.toLocaleString("en-IN");
}

export function interval(lo: number | null, hi: number | null): string {
  return lo === null || hi === null ? "" : `95%: ${signed(lo)} to ${signed(hi)}`;
}

/**
 * "two of six models beat", "one of six models beats", "none of the six models beats", "all six
 * models beat": a count of models with its verb, in lower case for the start of a clause.
 */
export function ofModels(k: number, n: number, singular: string, plural: string): string {
  if (n === 1) return k === 1 ? `the model ${singular}` : `the model does not ${plural}`;
  if (k === 0) return n === 2 ? `neither model ${singular}` : `none of the ${countWord(n)} models ${singular}`;
  if (k === n) return n === 2 ? `both models ${plural}` : `all ${countWord(n)} models ${plural}`;
  return `${countWord(k)} of ${countWord(n)} models ${k === 1 ? singular : plural}`;
}

/** The value every entry shares, to the nearest km, ignoring missing ones; null when they differ. */
export function commonValue(values: (number | null | undefined)[]): number | null {
  const known = values.filter((v): v is number => v !== null && v !== undefined);
  if (!known.length) return null;
  return known.every((v) => Math.round(v) === Math.round(known[0])) ? known[0] : null;
}

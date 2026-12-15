// The site bundle (plan Task 11): JSON tables and float32 dot files under data/.

export interface PlacesJson {
  id: number[];
  name: string[];
  state: string[];
  tier: string[];
  lat: number[];
  lon: number[];
}

export interface ModelEntry {
  key: string;
  label: string;
  family: "indian" | "global";
  params_b: number;
  quant: string;
  /** A licence limit shown beside the model's numbers; empty when none. */
  note: string;
  best_layer: number;
  median_km: number | null;
  ci_lo: number | null;
  ci_hi: number | null;
  floor_median_km: number | null;
  gain_km: number | null;
  /** The gain's 95% interval, from the same draws over whole states as the median's. */
  gain_ci_lo: number | null;
  gain_ci_hi: number | null;
  centre_median_km: number | null;
  state_centre_median_km: number | null;
  layers: (number | null)[];
  /** Spelling only on the dev places, beside the layer curve (which is on dev too). */
  layers_floor_km?: number | null;
  /** Cities, towns and villages: median, spelling only and gain with its interval. */
  tiers?: TierNumbers[];
}

export interface TierNumbers {
  tier: "city" | "town" | "village";
  n: number;
  median_km: number | null;
  floor_median_km: number | null;
  gain_km: number | null;
  gain_ci_lo: number | null;
  gain_ci_hi: number | null;
}

export interface StateNumbers {
  n: number;
  median_km: number | null;
  floor_median_km: number | null;
  gain_km: number | null;
}

export type StatesJson = Record<string, Record<string, StateNumbers>>;

export const SPELLING = "spelling";

function url(path: string): string {
  return `${import.meta.env.BASE_URL}data/${path}`;
}

export async function loadJson<T>(path: string): Promise<T> {
  const res = await fetch(url(path));
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Decoded positions as (latitude, longitude) pairs, in the row order of places.json. */
export async function loadDots(key: string, n: number): Promise<Float32Array> {
  const res = await fetch(url(`pred/${key}.bin`));
  if (!res.ok) throw new Error(`pred/${key}.bin: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const view = new DataView(buf);
  if (buf.byteLength !== n * 8) throw new Error(`pred/${key}.bin: wrong size`);
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

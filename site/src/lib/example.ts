import type { PlacesJson } from "./data";
import { distanceKm } from "./describe";

function errorKm(places: PlacesJson, dots: Float32Array, i: number): number {
  return distanceKm(places.lat[i], places.lon[i], dots[2 * i], dots[2 * i + 1]);
}

/**
 * The page's own example before the visitor picks a place: the place with the median gain of the
 * model over spelling only, so the example neither flatters the model nor runs it down. When the
 * dots are spelling only's own, the place with the median spelling-only error.
 */
export function typicalPlace(
  places: PlacesJson,
  dots: Float32Array | null,
  spellingDots: Float32Array | null,
): number | null {
  if (!dots || !spellingDots) return null;
  const own = dots === spellingDots;
  const rows: { row: number; v: number }[] = [];
  for (let i = 0; i < places.id.length; i++) {
    const err = errorKm(places, dots, i);
    rows.push({ row: i, v: own ? err : errorKm(places, spellingDots, i) - err });
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a.v - b.v);
  return rows[Math.floor((rows.length - 1) / 2)].row;
}

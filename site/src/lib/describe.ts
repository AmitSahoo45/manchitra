// Words for a decoded dot: distance and compass direction only (rule R2). Mirrors geo.py.
import type { PlacesJson } from "./data";

export type Direction =
  | "north"
  | "north-east"
  | "east"
  | "south-east"
  | "south"
  | "south-west"
  | "west"
  | "north-west";

const DIRECTIONS: Direction[] = [
  "north",
  "north-east",
  "east",
  "south-east",
  "south",
  "south-west",
  "west",
  "north-west",
];
const EARTH_RADIUS_KM = 6371.0088;
const RAD = Math.PI / 180;

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dp = (lat2 - lat1) * RAD;
  const dl = (lon2 - lon1) * RAD;
  const a =
    Math.sin(dp / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(Math.max(a, 0), 1)));
}

/** Compass direction from point 1 to point 2: the initial bearing in 45 degree sectors. */
export function direction8(lat1: number, lon1: number, lat2: number, lon2: number): Direction {
  const p1 = lat1 * RAD;
  const p2 = lat2 * RAD;
  const dl = (lon2 - lon1) * RAD;
  const bearing =
    Math.atan2(
      Math.sin(dl) * Math.cos(p2),
      Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl),
    ) / RAD;
  const sector = Math.floor((((bearing % 360) + 360) % 360 + 22.5) / 45) % 8;
  return DIRECTIONS[sector];
}

export function describeError(km: number, direction: Direction): string {
  if (km < 0.5) return "less than 1 km from its real position";
  return `${Math.round(km).toLocaleString("en-IN")} km ${direction} of its real position`;
}

export function describeShort(km: number, direction: Direction): string {
  if (km < 0.5) return "less than 1 km off";
  return `${Math.round(km).toLocaleString("en-IN")} km ${direction}`;
}

/** Distance and direction from a place's real position to its position under `dots`. */
export function errorAt(
  places: PlacesJson,
  dots: Float32Array | undefined | null,
  row: number,
): { km: number; direction: Direction } | null {
  if (!dots) return null;
  const lat = places.lat[row];
  const lon = places.lon[row];
  const glat = dots[2 * row];
  const glon = dots[2 * row + 1];
  return { km: distanceKm(lat, lon, glat, glon), direction: direction8(lat, lon, glat, glon) };
}

// The dot view's projection: a flat grid scaled by cos(22°), fitted inside the view, north up.
// Fixed bounds (plan Task 12): latitude 6 to 37.5, longitude 68 to 97.5. No map data is used.

export interface View {
  width: number;
  height: number;
  padding: number;
}

export interface Point {
  x: number;
  y: number;
}

const LAT_MIN = 6;
const LAT_MAX = 37.5;
const LON_MIN = 68;
const LON_MAX = 97.5;
const LAT_MID = (LAT_MIN + LAT_MAX) / 2;
const LON_MID = (LON_MIN + LON_MAX) / 2;
const COS22 = Math.cos((22 * Math.PI) / 180);
const SPAN_X = (LON_MAX - LON_MIN) * COS22;
const SPAN_Y = LAT_MAX - LAT_MIN;

function scale(view: View): number {
  return Math.min(
    (view.width - 2 * view.padding) / SPAN_X,
    (view.height - 2 * view.padding) / SPAN_Y,
  );
}

export function project(lat: number, lon: number, view: View): Point {
  const s = scale(view);
  return {
    x: view.width / 2 + (lon - LON_MID) * COS22 * s,
    y: view.height / 2 - (lat - LAT_MID) * s,
  };
}

export function clampToView(p: Point, view: View): Point & { clipped: boolean } {
  const x = Math.min(Math.max(p.x, view.padding), view.width - view.padding);
  const y = Math.min(Math.max(p.y, view.padding), view.height - view.padding);
  return { x, y, clipped: x !== p.x || y !== p.y };
}

/**
 * The projection as x = ax * lon + bx, y = ay * lat + by. It is linear, so the dot view moves
 * thousands of dots per frame with two multiply-adds each instead of a call per dot.
 */
export function linearCoefficients(view: View): { ax: number; bx: number; ay: number; by: number } {
  const o = project(0, 0, view);
  const u = project(1, 1, view);
  return { ax: u.x - o.x, bx: o.x, ay: u.y - o.y, by: o.y };
}

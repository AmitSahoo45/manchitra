// Where India sits in the sky: the dot projection fitted into one rectangle of a larger canvas.
import { linearCoefficients } from "./projection";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
  padding: number;
}

export interface Coefficients {
  ax: number;
  bx: number;
  ay: number;
  by: number;
}

/** The screen width at which the layout turns from phone to wide; the stylesheet uses the same. */
export const WIDE = 900;

/** The projection (x = ax * lon + bx, y = ay * lat + by) with India centred in `r`, north up. */
export function fitCoefficients(r: Rect): Coefficients {
  const k = linearCoefficients({ width: r.width, height: r.height, padding: r.padding });
  return { ax: k.ax, bx: k.bx + r.x, ay: k.ay, by: k.by + r.y };
}

/**
 * The rectangle India is fitted into: the right part of a wide screen, so the text column on the
 * left sits on empty sky; on a phone, the whole width, between the headline and the search.
 */
export function skyRect(width: number, height: number): Rect {
  if (width >= WIDE) {
    const x = Math.round(width * 0.36);
    return { x, y: 0, width: width - x, height, padding: 36 };
  }
  // From under the headline to 62% of the height, where the stylesheet starts the key and prompt.
  const y = Math.round(height * 0.13);
  return { x: 0, y, width, height: Math.round(height * 0.62) - y, padding: 12 };
}

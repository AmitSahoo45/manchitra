import { describe, expect, it } from "vitest";
import placesRaw from "../../public/data/places.json?raw";
import type { PlacesJson } from "./data";
import { type Layer, paintScene, tippedView } from "./footerView";

const places = JSON.parse(placesRaw) as PlacesJson;

// Kanyakumari (south tip), Leh (far north), Kohima (north-east), Bhuj (west).
const south = [8.08, 77.54] as const;
const north = [34.16, 77.58] as const;
const east = [25.67, 94.11] as const;
const west = [23.25, 69.67] as const;

describe("tippedView", () => {
  const w = 1440;
  const h = 420;

  it("tips India back toward the north: the south sits low and near, the north high and far", () => {
    const s = tippedView(...south, w, h);
    const n = tippedView(...north, w, h);
    expect(s.y).toBeGreaterThan(n.y);
    expect(s.size).toBeGreaterThan(n.size);
    expect(s.alpha).toBeGreaterThan(n.alpha);
  });

  it("keeps east on the right and west on the left", () => {
    expect(tippedView(...east, w, h).x).toBeGreaterThan(tippedView(...west, w, h).x);
  });

  it("puts the mainland's corners inside the scene on a wide screen and on a phone", () => {
    const sizes: [number, number][] = [
      [1440, 420],
      [390, 240],
    ];
    for (const [sw, sh] of sizes) {
      for (const p of [south, north, east, west]) {
        const v = tippedView(p[0], p[1], sw, sh);
        expect(v.x).toBeGreaterThan(0);
        expect(v.x).toBeLessThan(sw);
        expect(v.y).toBeGreaterThan(0);
        expect(v.y).toBeLessThan(sh);
      }
    }
  });

  it("puts every place inside the scene, the islands too, on phones and on wide screens", () => {
    // The scene's sizes at 360 and 390 px wide (78vw high) and at 1440 and 1920 px (30vw, at most 440).
    const sizes: [number, number][] = [
      [360, 281],
      [390, 304],
      [1440, 432],
      [1920, 440],
    ];
    for (const [sw, sh] of sizes) {
      const outside: string[] = [];
      for (let i = 0; i < places.lat.length; i++) {
        const v = tippedView(places.lat[i], places.lon[i], sw, sh);
        const r = v.size / 2;
        if (!(v.x - r >= 0 && v.x + r <= sw && v.y - r >= 0 && v.y + r <= sh)) outside.push(places.name[i]);
      }
      expect(outside, `${sw} by ${sh}`).toEqual([]);
    }
  });
});

const CREAM: [number, number, number] = [233, 228, 212];

/** A layer's pixel at (x, y) as [red, green, blue, alpha], the bytes of ImageData. */
function pixel(layer: Layer, x: number, y: number): number[] {
  const bytes = new Uint8Array(layer.pixels.buffer, layer.pixels.byteOffset, layer.pixels.byteLength);
  const p = 4 * (y * layer.width + x);
  return [bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]];
}

describe("paintScene", () => {
  it("sizes its layers: the lights at the screen's own pixels, the glow at a quarter of the page's", () => {
    const { glow, lights } = paintScene([20], [80], 360, 281, 2, CREAM);
    expect([lights.width, lights.height, lights.pixels.length]).toEqual([720, 562, 720 * 562]);
    expect([glow.width, glow.height, glow.pixels.length]).toEqual([90, 71, 90 * 71]);
  });

  it("adds the light up before rounding it, so crowded pixels turn white and never another colour", () => {
    // A phone, where the places crowd the most.
    const { glow, lights } = paintScene(places.lat, places.lon, 360, 281, 2, CREAM);
    for (const layer of [glow, lights]) {
      let litPixels = 0;
      for (let y = 0; y < layer.height; y++) {
        for (let x = 0; x < layer.width; x++) {
          const [r, g, b, a] = pixel(layer, x, y);
          if (!a) continue;
          litPixels++;
          // Cream, or whiter: no channel falls below the light's own colour.
          if (r < CREAM[0] - 1 || g < CREAM[1] - 1 || b < CREAM[2] - 1) {
            expect([x, y, r, g, b]).toEqual("a pixel no darker than cream in any channel");
          }
        }
      }
      expect(litPixels).toBeGreaterThan(1000);
    }
  });

  it("shows a lone place, and a near place brighter than a far one", () => {
    const south = [8.08, 77.54] as const;
    const north = [34.16, 77.58] as const;
    const { lights } = paintScene([south[0], north[0]], [south[1], north[1]], 1440, 432, 1, CREAM);
    const peak = (lat: number, lon: number) => {
      const v = tippedView(lat, lon, 1440, 432);
      let best = 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) best = Math.max(best, pixel(lights, Math.round(v.x) + dx, Math.round(v.y) + dy)[3]);
      }
      return best;
    };
    const near = peak(...south);
    const far = peak(...north);
    expect(far).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(far);
  });
});

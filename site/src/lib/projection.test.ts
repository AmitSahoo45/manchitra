import { describe, expect, it, test } from "vitest";
import { clampToView, project, linearCoefficients } from "./projection";

test("north is up and the centre of the bounds is the centre of the view", () => {
  const v = { width: 400, height: 400, padding: 0 };
  expect(project(30, 80, v).y).toBeLessThan(project(10, 80, v).y);
  expect(project(21.75, 82.75, v).x).toBeCloseTo(200, 0);
  expect(project(21.75, 82.75, v).y).toBeCloseTo(200, 0);
});

test("the bounds fit inside the view, the taller side touching the padding", () => {
  const v = { width: 400, height: 400, padding: 10 };
  const top = project(37.5, 82.75, v);
  const bottom = project(6, 82.75, v);
  expect(top.y).toBeCloseTo(10, 6);
  expect(bottom.y).toBeCloseTo(390, 6);
  const west = project(21.75, 68, v);
  const east = project(21.75, 97.5, v);
  expect(west.x).toBeGreaterThan(10);
  expect(east.x).toBeLessThan(390);
  expect(east.x - 200).toBeCloseTo(200 - west.x, 6);
});

test("an east-west degree is shorter than a north-south degree by cos(22)", () => {
  const v = { width: 400, height: 400, padding: 0 };
  const dx = project(21.75, 83.75, v).x - project(21.75, 82.75, v).x;
  const dy = project(21.75, 82.75, v).y - project(22.75, 82.75, v).y;
  expect(dx / dy).toBeCloseTo(Math.cos((22 * Math.PI) / 180), 6);
});

test("an off-canvas dot is clamped and flagged", () => {
  const v = { width: 400, height: 400, padding: 8 };
  expect(clampToView({ x: -50, y: 120 }, v)).toEqual({ x: 8, y: 120, clipped: true });
  expect(clampToView({ x: 100, y: 120 }, v)).toEqual({ x: 100, y: 120, clipped: false });
  expect(clampToView({ x: 500, y: 900 }, v)).toEqual({ x: 392, y: 392, clipped: true });
});

describe("the projection's coefficients", () => {
  it("reproduce the projection exactly, since it is linear in latitude and longitude", () => {
    const view = { width: 600, height: 600, padding: 14 };
    const { ax, bx, ay, by } = linearCoefficients(view);
    for (const [lat, lon] of [[8.5, 76.9], [28.6, 77.2], [22.6, 88.4], [34.1, 74.8]]) {
      const p = project(lat, lon, view);
      expect(ax * lon + bx).toBeCloseTo(p.x, 9);
      expect(ay * lat + by).toBeCloseTo(p.y, 9);
    }
  });
});

import type { ModelEntry } from "../../lib/data";
import { commonValue, km, shortName, sizeText } from "../../lib/labels";
import { niceTicks } from "../../lib/scale";

/** The narrowest plot the labels must fit (a phone), in CSS pixels; wider plots have more room. */
const PHONE_W = 290;
const PHONE_H = 220;
const CHAR = 7.2; // the width of one label character at the label size, roughly
const LINE = 16;
const GAP = 10;
const DOT = 14;

export type LabelPos = "right" | "left" | "below" | "above";

export interface LabelPoint {
  text: string;
  /** Percent of the plot's width and height. */
  left: number;
  top: number;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function labelBox(p: LabelPoint, pos: LabelPos, W: number, H: number): Box {
  const cx = (p.left / 100) * W;
  const cy = (p.top / 100) * H;
  const w = p.text.length * CHAR;
  if (pos === "right") return { x: cx + GAP, y: cy - LINE / 2, w, h: LINE };
  if (pos === "left") return { x: cx - GAP - w, y: cy - LINE / 2, w, h: LINE };
  if (pos === "below") return { x: cx - w / 2, y: cy + 8, w, h: LINE };
  return { x: cx - w / 2, y: cy - 8 - LINE, w, h: LINE };
}

function dotBox(p: LabelPoint, W: number, H: number): Box {
  return { x: (p.left / 100) * W - DOT / 2, y: (p.top / 100) * H - DOT / 2, w: DOT, h: DOT };
}

/** The area two boxes share, in square pixels. */
function shared(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Each label's box and its dot's box, in pixels on a W by H plot. */
export function labelBoxes(pts: LabelPoint[], pos: LabelPos[], W: number, H: number): { label: Box; dot: Box }[] {
  return pts.map((p, i) => ({ label: labelBox(p, pos[i], W, H), dot: dotBox(p, W, H) }));
}

/**
 * Where each label goes: right of its dot when that fits the plot and clears every dot and every
 * label placed before it, else left, below or above, tried in that order on the narrowest plot.
 * When none is clear, the one that leaves the plot least and covers least.
 */
export function placeLabels(pts: LabelPoint[], W = PHONE_W, H = PHONE_H): LabelPos[] {
  const dots = pts.map((p) => dotBox(p, W, H));
  const labels: Box[] = [];
  return pts.map((p, i) => {
    const cost = (b: Box) => {
      const out = Math.max(0, -4 - b.x) + Math.max(0, b.x + b.w - W - 4) + Math.max(0, -6 - b.y) + Math.max(0, b.y + b.h - H - 6);
      const covered =
        dots.reduce((a, d, j) => (j === i ? a : a + shared(b, d)), 0) + labels.reduce((a, l) => a + shared(b, l), 0);
      return out * 1000 + covered;
    };
    let best: LabelPos = "right";
    let bestCost = Infinity;
    for (const o of ["right", "left", "below", "above"] as const) {
      const c = cost(labelBox(p, o, W, H));
      if (c < bestCost) {
        best = o;
        bestCost = c;
      }
      if (c === 0) break;
    }
    labels.push(labelBox(p, best, W, H));
    return best;
  });
}

interface Point {
  key: string;
  label: string;
  size: number;
  median: number;
  floor: number | null;
  x: number;
}

/**
 * Median error against size, on a doubling scale, with the spelling-only median on the same places
 * as a dashed line (rule R3). HTML placed by percent, like the other charts.
 */
export function SizeChart({ models }: { models: ModelEntry[] }) {
  const pts: Point[] = models
    .filter((m) => m.median_km !== null && m.params_b > 0)
    .map((m) => ({
      key: m.key,
      label: shortName(m.label),
      size: m.params_b,
      median: m.median_km as number,
      floor: m.floor_median_km,
      x: Math.log2(m.params_b),
    }))
    .sort((a, b) => a.x - b.x);
  if (pts.length < 2) return null;
  const floor = commonValue(models.map((m) => m.floor_median_km));
  const ys = pts.map((p) => p.median).concat(floor !== null ? [floor] : []);
  const y0 = Math.floor((Math.min(...ys) - 15) / 50) * 50;
  const y1 = Math.ceil((Math.max(...ys) + 15) / 50) * 50;
  const x0 = Math.floor(pts[0].x) - 0.3;
  const x1 = Math.ceil(pts[pts.length - 1].x) + 0.3;
  const left = (x: number) => ((x - x0) / (x1 - x0)) * 100;
  const top = (y: number) => ((y1 - y) / (y1 - y0)) * 100;
  const pct = (v: number) => `${v.toFixed(2)}%`;
  const xticks: number[] = [];
  for (let e = Math.ceil(x0); e <= Math.floor(x1); e++) xticks.push(e);
  const yticks = niceTicks(y0, y1, 4);
  const pos = placeLabels(pts.map((p) => ({ text: p.label, left: left(p.x), top: top(p.median) })));
  return (
    <figure className="size-chart">
      <div className="sc-frame">
        <div className="sc-yaxis" aria-hidden="true">
          {yticks.map((t) => (
            <span key={t} className="sc-ytick" style={{ top: pct(top(t)) }}>
              {t}
            </span>
          ))}
        </div>
        <div className="sc-plot" aria-hidden="true">
          {yticks.map((t) => (
            <span key={t} className="sc-grid" style={{ top: pct(top(t)) }} />
          ))}
          {floor !== null && (
            <>
              <span className="sc-floor" style={{ top: pct(top(floor)) }} />
              <span className="sc-floor-label" style={{ top: pct(top(floor)) }}>
                Spelling only, {km(floor)}
              </span>
            </>
          )}
          {pts.map((p, i) => (
            <span key={p.key} className="sc-point" data-pos={pos[i]} style={{ left: pct(left(p.x)), top: pct(top(p.median)) }}>
              <span className="sc-dot" />
              <span className="sc-label">{p.label}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="sc-xaxis" aria-hidden="true">
        {xticks.map((e) => (
          <span key={e} className="sc-xtick" style={{ left: pct(left(e)) }}>
            {2 ** e}B
          </span>
        ))}
      </div>
      <figcaption>
        Median error in km on the same places, against size in billions of parameters, which
        doubles at each step. Lower is closer. Dashed: spelling only.
      </figcaption>
      <details className="table-view">
        <summary>See the sizes as a table</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Size</th>
                <th scope="col">Median error</th>
                <th scope="col">Spelling only</th>
              </tr>
            </thead>
            <tbody>
              {pts.map((p) => (
                <tr key={p.key}>
                  <th scope="row">{p.label}</th>
                  <td>{sizeText(p.size)}</td>
                  <td>{km(p.median)}</td>
                  <td>{km(p.floor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

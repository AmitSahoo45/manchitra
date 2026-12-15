import { useState, type PointerEvent } from "react";
import type { ModelEntry } from "../../lib/data";
import { shortName } from "../../lib/labels";
import { edgeOf, linear, niceTicks } from "../../lib/scale";

interface Props {
  models: ModelEntry[];
  selected: string;
}

const W = 1000;
const H = 400;

function km(v: number): string {
  return `${Math.round(v).toLocaleString("en-IN")} km`;
}

function pathOf(layers: (number | null)[], x: (v: number) => number, y: (v: number) => number): string {
  let d = "";
  let pen = false;
  layers.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}

/**
 * Median error at each layer on the dev places, every model in grey and the chosen one in gold,
 * with spelling only on the same places as a dashed line (rule R3). Lines are SVG stretched to the
 * box; text and markers are HTML placed by percent, so neither distorts.
 */
export function LayerChart({ models, selected }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const sel = models.find((m) => m.key === selected) ?? models[0];
  if (!sel) return null;
  const floor = sel.layers_floor_km ?? null;
  const values = models.flatMap((m) => m.layers.filter((v): v is number => v !== null));
  if (floor !== null) values.push(floor);
  const y0 = Math.floor(Math.min(...values) / 50) * 50;
  const y1 = Math.ceil(Math.max(...values) / 50) * 50;
  const maxLayer = Math.max(...models.map((m) => m.layers.length - 1), 1);
  const x = linear([0, maxLayer], [0, W]);
  const y = linear([y0, y1], [H, 0]);
  const top = (v: number) => `${((y(v) / H) * 100).toFixed(2)}%`;
  const left = (i: number) => `${((x(i) / W) * 100).toFixed(2)}%`;
  const best = sel.layers[sel.best_layer] ?? null;
  const name = shortName(sel.label);
  const hovered = hover !== null ? (sel.layers[hover] ?? null) : null;

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * maxLayer);
    setHover(Math.min(Math.max(i, 0), sel.layers.length - 1));
  }

  return (
    <figure className="layer-chart">
      {best !== null && (
        <p className="lc-stat">
          <span className="lc-stat-dot" aria-hidden="true" />
          {name}: {km(best)} at layer {sel.best_layer}
          {floor !== null && `, against ${km(floor)} for spelling only on the same places`}.
        </p>
      )}
      <div className="lc-frame">
        <div className="lc-yaxis" aria-hidden="true">
          {niceTicks(y0, y1, 4).map((t) => (
            <span key={t} className="lc-ytick" style={{ top: top(t) }}>
              {t}
            </span>
          ))}
        </div>
        <div className="lc-plot" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            {niceTicks(y0, y1, 4).map((t) => (
              <line key={t} className="lc-grid" x1={0} x2={W} y1={y(t)} y2={y(t)} />
            ))}
            {floor !== null && <line className="lc-floor" x1={0} x2={W} y1={y(floor)} y2={y(floor)} />}
            {models
              .filter((m) => m.key !== sel.key)
              .map((m) => (
                <path key={m.key} className="lc-line" d={pathOf(m.layers, x, y)} />
              ))}
            <path className="lc-line sel" d={pathOf(sel.layers, x, y)} />
            {hover !== null && <line className="lc-hover" x1={x(hover)} x2={x(hover)} y1={0} y2={H} />}
          </svg>
          {floor !== null && (
            <span className="lc-floor-label" style={{ top: top(floor) }}>
              Spelling only, {km(floor)}
            </span>
          )}
          {best !== null && (
            <span className="lc-best" style={{ left: left(sel.best_layer), top: top(best) }} />
          )}
          {hover !== null && hovered !== null && (
            <span
              className="lc-tip"
              style={{ left: left(hover), top: top(hovered) }}
              data-flip={hover > maxLayer * 0.6 || undefined}
            >
              Layer {hover}: {km(hovered)}
              {floor !== null && <span>Spelling only: {km(floor)}</span>}
            </span>
          )}
        </div>
      </div>
      <div className="lc-xaxis" aria-hidden="true">
        {niceTicks(0, maxLayer, 5).map((t) => (
          <span key={t} className="lc-xtick" data-edge={edgeOf((x(t) / W) * 100)} style={{ left: left(t) }}>
            {t}
          </span>
        ))}
      </div>
      <figcaption>
        Median error in km at each layer, from the name going in (layer 0) to the last layer, on
        the places used to choose the layer. Lower is closer. Gold: {name}.
        {models.length > 1 && " Grey: the other models."}
        {floor !== null && " Dashed: spelling only on the same places."}
      </figcaption>
      <details className="table-view">
        <summary>See {name}’s layers as a table</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Layer</th>
                <th scope="col">Median error</th>
                <th scope="col">Spelling only</th>
              </tr>
            </thead>
            <tbody>
              {sel.layers.map((v, i) => (
                <tr key={i}>
                  <th scope="row">{i}</th>
                  <td>{v === null ? "–" : km(v)}</td>
                  <td>{floor === null ? "–" : km(floor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

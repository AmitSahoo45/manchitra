import { interval, signedKm, VERDICT_TEXT, verdict } from "../../lib/labels";
import { edgeOf, niceTicks } from "../../lib/scale";

export interface GainRow {
  key: string;
  label: string;
  sub?: string;
  /** Km closer than spelling only; negative is further. */
  value: number | null;
  lo: number | null;
  hi: number | null;
  /** The row's own numbers beside spelling only, for example "449 km vs 490 km". */
  aside: string;
  tip: string[];
}

interface Props {
  rows: GainRow[];
  domain: [number, number];
  zeroLabel: string;
  axisLabel: string;
  /** The row on show, when the names switch the model. */
  selected?: string;
  /** Makes each name a button that puts its model on show. */
  onSelect?: (key: string) => void;
  /** Models whose dots did not load: not offered, and marked as such. */
  missing?: ReadonlySet<string>;
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Dot and 95% interval per model on one km axis, with spelling only as the zero line. HTML
 * positioned by percent, so it fits any width without measuring. A filled dot means the whole
 * interval sits on one side of zero; an open dot means no clear difference. Each row also says its
 * gain and interval in words, so nothing depends on hovering.
 */
export function GainRows({ rows, domain, zeroLabel, axisLabel, selected, onSelect, missing }: Props) {
  const [d0, d1] = domain;
  const pct = (v: number) => round(Math.min(100, Math.max(0, ((v - d0) / (d1 - d0)) * 100)));
  const ticks = niceTicks(d0, d1, 4).filter((t) => t !== 0);
  return (
    <div className="gain-chart">
      <ol className="gc-rows">
        {rows.map((r) => {
          const v = verdict(r.lo, r.hi);
          const failed = missing?.has(r.key) ?? false;
          return (
            <li key={r.key} className={onSelect && r.key === selected ? "gc-row selected" : "gc-row"}>
              <span className="gc-label">
                {onSelect ? (
                  <>
                    <button
                      type="button"
                      className="gc-pick"
                      aria-pressed={r.key === selected}
                      disabled={failed}
                      onClick={() => onSelect(r.key)}
                    >
                      {r.label}
                    </button>
                    {failed ? (
                      <span className="gc-onshow gc-failed">Could not load</span>
                    ) : (
                      r.key === selected && (
                        <span className="gc-onshow" aria-hidden="true">
                          On show
                        </span>
                      )
                    )}
                  </>
                ) : (
                  <span className="gc-name">{r.label}</span>
                )}
                {r.sub && <span className="gc-sub">{r.sub}</span>}
              </span>
              <span className="gc-track" aria-hidden="true">
                {ticks.map((t) => (
                  <span key={t} className="gc-grid" style={{ left: `${pct(t)}%` }} />
                ))}
                <span className="gc-zero" style={{ left: `${pct(0)}%` }} />
                {r.lo !== null && r.hi !== null && (
                  <span
                    className="gc-whisker"
                    style={{ left: `${pct(r.lo)}%`, width: `${round(pct(r.hi) - pct(r.lo))}%` }}
                  />
                )}
                {r.value !== null && (
                  <span
                    className={v === "unclear" ? "gc-dot open" : "gc-dot"}
                    style={{ left: `${pct(r.value)}%` }}
                  />
                )}
              </span>
              <span className="gc-aside">
                {r.aside}
                {r.value !== null && (
                  <span className="gc-gain">
                    Gain {signedKm(r.value)}
                    {r.lo !== null && r.hi !== null && ` (${interval(r.lo, r.hi)})`}
                  </span>
                )}
                <span className={`gc-verdict gc-verdict-${v}`}>{VERDICT_TEXT[v]}</span>
              </span>
              <span className="gc-tip" aria-hidden="true">
                {r.tip.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="gc-axis" aria-hidden="true">
        <span className="gc-axis-track">
          {ticks.map((t) => (
            <span key={t} className="gc-tick" data-edge={edgeOf(pct(t))} style={{ left: `${pct(t)}%` }}>
              {t > 0 ? `+${t}` : `${t}`.replace("-", "−")}
            </span>
          ))}
          <span className="gc-zero-label" style={{ left: `${pct(0)}%` }}>
            {zeroLabel}
          </span>
        </span>
      </div>
      <p className="gc-axis-label">{axisLabel}</p>
    </div>
  );
}

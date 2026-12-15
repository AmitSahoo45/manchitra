import { useState } from "react";
import type { ModelEntry, StatesJson } from "../lib/data";
import { interval, km, shortName, signedKm, sizeText, tierPlural } from "../lib/labels";

type Dir = "ascending" | "descending";

function useSort<K extends string>(initial: K, dir: Dir = "ascending") {
  const [sort, setSort] = useState<{ key: K; dir: Dir }>({ key: initial, dir });
  const toggle = (key: K) =>
    setSort((s) => ({
      key,
      dir: s.key === key && s.dir === "ascending" ? "descending" : "ascending",
    }));
  const aria = (key: K) => (sort.key === key ? sort.dir : "none");
  return { sort, toggle, aria };
}

function compare(a: number | string | null, b: number | string | null, dir: Dir): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // empty cells last, either way
  if (b === null) return -1;
  const c = typeof a === "string" ? a.localeCompare(String(b)) : a - Number(b);
  return dir === "ascending" ? c : -c;
}

function SortHeader<K extends string>(props: {
  id: K;
  label: string;
  aria: (k: K) => "ascending" | "descending" | "none";
  toggle: (k: K) => void;
}) {
  return (
    <th scope="col" aria-sort={props.aria(props.id)}>
      <button type="button" className="sort" onClick={() => props.toggle(props.id)}>
        {props.label}
      </button>
    </th>
  );
}

type ModelCol = "label" | "params_b" | "median_km" | "floor_median_km" | "gain_km";

export function ModelTable({ models }: { models: ModelEntry[] }) {
  const { sort, toggle, aria } = useSort<ModelCol>("median_km");
  const rows = [...models].sort((a, b) => compare(a[sort.key], b[sort.key], sort.dir));
  const centre = models.find((m) => m.centre_median_km !== null)?.centre_median_km ?? null;
  const stateCentre =
    models.find((m) => m.state_centre_median_km !== null)?.state_centre_median_km ?? null;
  return (
    <div className="table-wrap">
      <table>
        <caption>
          Median error on held-out places, beside a spelling-only guess on the same places. Guessing the centre of India is off by {km(centre)}; guessing the
          centre of the right state, by {km(stateCentre)}. Ranges are 95% intervals from resampling
          whole states.
        </caption>
        <thead>
          <tr>
            <SortHeader id="label" label="Model" aria={aria} toggle={toggle} />
            <SortHeader id="params_b" label="Size" aria={aria} toggle={toggle} />
            <SortHeader id="median_km" label="Median error" aria={aria} toggle={toggle} />
            <SortHeader id="floor_median_km" label="Spelling only" aria={aria} toggle={toggle} />
            <SortHeader id="gain_km" label="Gain" aria={aria} toggle={toggle} />
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.key}>
              <th scope="row">
                {shortName(m.label)}
                <span className="row-note">
                  {m.family === "indian" ? "Indian-built" : "Global"}, layer {m.best_layer}
                </span>
                {m.note && <span className="row-note">{m.note}</span>}
              </th>
              <td>{sizeText(m.params_b)}</td>
              <td>
                {km(m.median_km)}
                <span className="row-note">{interval(m.ci_lo, m.ci_hi)}</span>
              </td>
              <td>{km(m.floor_median_km)}</td>
              <td>
                {signedKm(m.gain_km)}
                <span className="row-note">{interval(m.gain_ci_lo, m.gain_ci_hi)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type StateCol = "state" | "n" | "median_km" | "floor_median_km" | "gain_km";

export function StateTable({ states, model, label }: {
  states: StatesJson;
  model: string;
  label: string;
}) {
  const { sort, toggle, aria } = useSort<StateCol>("gain_km", "descending");
  const rows = Object.entries(states)
    .filter(([, byModel]) => byModel[model])
    .map(([state, byModel]) => ({ state, ...byModel[model] }))
    .sort((a, b) => compare(a[sort.key], b[sort.key], sort.dir));
  return (
    <div className="table-wrap">
      <table>
        <caption>
          {label}, state by state. Spelling only is the best of the three spelling decoders in
          that state. A gain near zero marks a blank spot: the model does no better than the
          letters of the name.
        </caption>
        <thead>
          <tr>
            <SortHeader id="state" label="State" aria={aria} toggle={toggle} />
            <SortHeader id="n" label="Places" aria={aria} toggle={toggle} />
            <SortHeader id="median_km" label="Median error" aria={aria} toggle={toggle} />
            <SortHeader id="floor_median_km" label="Spelling only" aria={aria} toggle={toggle} />
            <SortHeader id="gain_km" label="Gain" aria={aria} toggle={toggle} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.state}>
              <th scope="row">{r.state}</th>
              <td>{r.n.toLocaleString("en-IN")}</td>
              {r.median_km === null ? (
                <td colSpan={3} className="muted">
                  Not enough places
                </td>
              ) : (
                <>
                  <td>{km(r.median_km)}</td>
                  <td>{km(r.floor_median_km)}</td>
                  <td>{signedKm(r.gain_km)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const TIERS = ["city", "town", "village"] as const;

/** Cities, towns and villages for every model: the tier panels' numbers, with the gain's interval. */
export function TierTable({ models }: { models: ModelEntry[] }) {
  return (
    <div className="table-wrap">
      <table>
        <caption>
          Each model's median error on cities, towns and villages, beside a spelling-only guess on
          the same places. Gain is how many km closer the model gets, with its 95% interval from
          resampling whole states.
        </caption>
        <thead>
          <tr>
            <th scope="col">Model</th>
            <th scope="col">Median error</th>
            <th scope="col">Spelling only</th>
            <th scope="col">Gain</th>
          </tr>
        </thead>
        {TIERS.map((tier) => {
          const rows = models.flatMap((m) => {
            const t = m.tiers?.find((x) => x.tier === tier);
            return t ? [{ m, t }] : [];
          });
          if (!rows.length) return null;
          return (
            <tbody key={tier}>
              <tr>
                <th scope="rowgroup" colSpan={4} className="row-group">
                  {tierPlural(tier)}, {rows[0].t.n.toLocaleString("en-IN")} places
                </th>
              </tr>
              {rows.map(({ m, t }) => (
                <tr key={m.key}>
                  <th scope="row">{shortName(m.label)}</th>
                  <td>{km(t.median_km)}</td>
                  <td>{km(t.floor_median_km)}</td>
                  <td>
                    {signedKm(t.gain_km)}
                    <span className="row-note">{interval(t.gain_ci_lo, t.gain_ci_hi)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

import type { ModelEntry, TierNumbers } from "../../lib/data";
import { commonValue, countWord, km, ofModels, tierPlural, verdict } from "../../lib/labels";
import { chartDomain } from "../../lib/scale";
import { GainRows } from "../charts/GainRows";
import { TierTable } from "../ScoreTable";
import { byGain, tierRow } from "./rows";

const TIERS: TierNumbers["tier"][] = ["city", "town", "village"];

function tierOf(m: ModelEntry, tier: string): TierNumbers | undefined {
  return m.tiers?.find((t) => t.tier === tier);
}

function wins(models: ModelEntry[], tier: string): number {
  return models.filter((m) => {
    const t = tierOf(m, tier);
    return t !== undefined && verdict(t.gain_ci_lo, t.gain_ci_hi) === "better";
  }).length;
}

/** The same gain chart for cities, towns and villages, on one shared scale. */
export function Tiers({ models }: { models: ModelEntry[] }) {
  const withTiers = models.filter((m) => m.tiers?.length);
  if (!withTiers.length) return null;
  const n = withTiers.length;
  const cities = wins(withTiers, "city");
  const villages = wins(withTiers, "village");
  const share = (k: number) =>
    k === 0 ? "none" : k === n ? "all" : `${countWord(k)} of ${countWord(n)}`;
  const heading =
    n > 1 && cities === n && villages === 0
      ? "Every model beats spelling on cities. None does on villages."
      : `Cities: ${ofModels(cities, n, "beats", "beat")} spelling. Villages: ${share(villages)}.`;
  const ordered = byGain(withTiers);
  const domain = chartDomain(
    withTiers.flatMap((m) =>
      (m.tiers ?? []).flatMap((t) => [t.gain_ci_lo, t.gain_ci_hi, t.gain_km]),
    ).filter((v): v is number => v !== null),
    false,
  );
  return (
    <section className="section" aria-labelledby="tiers-title">
      <h2 id="tiers-title">{heading}</h2>
      <p className="section-lede">
        The same models, scored separately on cities, towns and villages. All three panels share one
        scale, so a dot further right is a bigger gain wherever it sits.
      </p>
      <div className="tier-panels">
        {TIERS.map((tier) => {
          const first = tierOf(withTiers[0], tier);
          if (!first) return null;
          const floor = commonValue(withTiers.map((m) => tierOf(m, tier)?.floor_median_km));
          const rows = ordered.flatMap((m) => {
            const t = tierOf(m, tier);
            return t ? [tierRow(m, t)] : [];
          });
          return (
            <div key={tier} className="tier-panel">
              <h3>{tierPlural(tier)}</h3>
              <p className="tier-sub">
                {first.n.toLocaleString("en-IN")} places. Spelling only:{" "}
                {floor !== null ? km(floor) : "beside each model"}
              </p>
              <GainRows
                rows={rows}
                domain={domain}
                zeroLabel="Spelling only"
                axisLabel="Km closer than spelling only"
              />
            </div>
          );
        })}
      </div>
      <details className="table-view">
        <summary>See cities, towns and villages as a table</summary>
        <TierTable models={ordered} />
      </details>
    </section>
  );
}

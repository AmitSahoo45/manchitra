import type { ModelEntry } from "../../lib/data";
import { capitalise, commonValue, km, ofModels, verdict } from "../../lib/labels";
import { chartDomain } from "../../lib/scale";
import { GainRows } from "../charts/GainRows";
import { ModelTable } from "../ScoreTable";
import { byGain, modelRow } from "./rows";

/** Every model's gain over spelling only, with its interval, as a chart and as a table. */
export function Scorecard({ models }: { models: ModelEntry[] }) {
  if (!models.length) return null;
  const ordered = byGain(models);
  const better = models.filter((m) => verdict(m.gain_ci_lo, m.gain_ci_hi) === "better").length;
  // One spelling-only median for every model when they were scored on the same places.
  const floor = commonValue(models.map((m) => m.floor_median_km));
  const heldOut = (models[0].tiers ?? []).reduce((a, t) => a + t.n, 0);
  const domain = chartDomain(
    models.flatMap((m) => [m.gain_ci_lo, m.gain_ci_hi, m.gain_km]).filter((v): v is number => v !== null),
    true,
  );
  return (
    <section className="section" aria-labelledby="scorecard-title">
      <h2 id="scorecard-title">
        {capitalise(ofModels(better, models.length, "beats", "beat"))} a guess from the spelling
        alone
      </h2>
      <p className="section-lede">
        A model knows something about a place only when it beats a guess made from the letters of
        the name.{" "}
        {heldOut > 0 ? `On the same ${heldOut.toLocaleString("en-IN")} held-out places` : "On the same places"},{" "}
        {floor !== null
          ? `that guess is off by a median ${km(floor)}.`
          : "that guess's median error is given beside each model."}{" "}
        Each dot is how many km closer a model gets; the line is its 95% interval from resampling
        whole states.
      </p>
      <GainRows
        rows={ordered.map(modelRow)}
        domain={domain}
        zeroLabel={floor !== null ? `Spelling only, ${km(floor)}` : "Spelling only"}
        axisLabel="Km closer than spelling only. Filled dot: the whole interval is on one side of the line. Open dot: no clear difference."
      />
      <details className="table-view">
        <summary>See the scorecard as a table</summary>
        <ModelTable models={models} />
      </details>
    </section>
  );
}

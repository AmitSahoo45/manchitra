import type { ReactNode } from "react";
import type { ModelEntry, TierNumbers } from "../../lib/data";
import { capitalise, commonValue, countWord, interval, km, shortName, signedKm, sizeText } from "../../lib/labels";
import { chartDomain } from "../../lib/scale";
import { duelHeading, heldOut, scoreHeading, sizeHeading, spearman, tierCount, tierHeading } from "../../lib/story";
import { GainRows } from "../charts/GainRows";
import { LayerChart } from "../charts/LayerChart";
import { layersText } from "../sections/Layers";
import { byGain, modelRow } from "../sections/rows";
import { Duel } from "./Duel";
import { SizeChart } from "./SizeChart";

interface Props {
  models: ModelEntry[];
  /** The model the story follows: the one on show, or the first. */
  model: ModelEntry | null;
  total: number;
  /** Models whose dots did not load: the lanes do not offer them. */
  missing: ReadonlySet<string>;
  onSelect: (key: string) => void;
  onLookup: () => void;
}

function gainText(g: number | null, lo: number | null, hi: number | null): string {
  if (g === null) return "";
  return `Gain ${signedKm(g)}${lo !== null && hi !== null ? ` (${interval(lo, hi)})` : ""}.`;
}

function tierOf(m: ModelEntry, tier: TierNumbers["tier"]): TierNumbers | undefined {
  return m.tiers?.find((t) => t.tier === tier);
}

function Screen({ step, wide = false, children }: { step: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className="screen" data-step={step} aria-labelledby={`story-${step}`}>
      <div className={wide ? "screen-card wide" : "screen-card"}>{children}</div>
    </section>
  );
}

/**
 * The story under the opening, one finding per screen. The sky behind follows the screen in the
 * middle of the window (App, lib/story.ts skyMode): the model's lights, the spelling's, the cities,
 * the villages, then dimmed while a chart has the screen.
 */
export function Story({ models, model, total, missing, onSelect, onLookup }: Props) {
  if (!model || !models.length) return null;
  const name = shortName(model.label);
  const n = heldOut(model);
  const places = n > 0 ? `the same ${n.toLocaleString("en-IN")} places` : "the same places";
  const city = tierOf(model, "city");
  const village = tierOf(model, "village");
  const villages = tierCount(models, "village");
  const worse =
    villages.worse === 0
      ? ""
      : ` ${capitalise(countWord(villages.worse))} of the ${countWord(villages.n)} models ${villages.worse === 1 ? "does" : "do"} worse.`;
  const sized = models.filter((m) => m.median_km !== null && m.params_b > 0);
  const sizes = sized.map((m) => m.params_b);
  const rho = spearman(sizes, sized.map((m) => m.median_km as number));
  const layers = layersText(models);
  const floor = commonValue(models.map((m) => m.floor_median_km));
  const domain = chartDomain(
    models.flatMap((m) => [m.gain_ci_lo, m.gain_ci_hi, m.gain_km]).filter((v): v is number => v !== null),
    true,
  );
  return (
    <div className="story">
      <Screen step="model">
        <h2 id="story-model">{duelHeading(model)}</h2>
        <Duel label={name} ai={model.median_km} floor={model.floor_median_km} />
        <p className="screen-note">
          Median distance from the real place, over {places}.{" "}
          {gainText(model.gain_km, model.gain_ci_lo, model.gain_ci_hi)}
        </p>
      </Screen>
      <Screen step="spelling">
        <h2 id="story-spelling">The letters of a name already point somewhere</h2>
        <Duel label={null} ai={null} floor={model.floor_median_km} />
        <p className="screen-note">
          A decoder that sees only the spelling of each name puts half the places within{" "}
          {km(model.floor_median_km)}. The sky now shows its guesses in blue. A model knows a place
          only when it beats this.
        </p>
      </Screen>
      {city && (
        <Screen step="city">
          <h2 id="story-city">{tierHeading(models, "city")}</h2>
          <Duel label={name} ai={city.median_km} floor={city.floor_median_km} />
          <p className="screen-note">
            Over {city.n.toLocaleString("en-IN")} cities. {gainText(city.gain_km, city.gain_ci_lo, city.gain_ci_hi)}
          </p>
        </Screen>
      )}
      {village && (
        <Screen step="village">
          <h2 id="story-village">{tierHeading(models, "village")}</h2>
          <Duel label={name} ai={village.median_km} floor={village.floor_median_km} />
          <p className="screen-note">
            Over {village.n.toLocaleString("en-IN")} villages, most of the places here.{" "}
            {gainText(village.gain_km, village.gain_ci_lo, village.gain_ci_hi)}
            {worse}
          </p>
        </Screen>
      )}
      <Screen step="layers" wide>
        <h2 id="story-layers">{layers.heading}</h2>
        <p className="screen-note">
          {layers.first && `${layers.first} `}Each model passes the name through dozens of layers, and
          we read every one. The layer we use is picked on other places, never on the places we score.{" "}
          {layers.scored}
        </p>
        <LayerChart models={models} selected={model.key} />
      </Screen>
      {sized.length > 1 && (
        <Screen step="size" wide>
          <h2 id="story-size">{sizeHeading(rho)}</h2>
          <p className="screen-note">
            {capitalise(countWord(sized.length))} models from {sizeText(Math.min(...sizes))} to{" "}
            {sizeText(Math.max(...sizes))} parameters. They also differ in maker and in how their
            weights were stored, so this is a tendency, not proof that size is the cause.
          </p>
          <SizeChart models={models} />
        </Screen>
      )}
      <Screen step="lanes" wide>
        <h2 id="story-lanes">{scoreHeading(models)}</h2>
        <p className="screen-note">
          Each dot is how many km closer a model gets than the spelling, with its 95% interval. Pick a
          name to light up that model's guesses.
        </p>
        <GainRows
          rows={byGain(models).map(modelRow)}
          domain={domain}
          zeroLabel={floor !== null ? `Spelling only, ${km(floor)}` : "Spelling only"}
          axisLabel="Km closer than spelling only. Filled dot: the whole interval is on one side of the line. Open dot: no clear difference."
          selected={model.key}
          onSelect={onSelect}
          missing={missing}
        />
      </Screen>
      <Screen step="end">
        <h2 id="story-end">Now look up your own town</h2>
        <p className="screen-note">
          Any of the {total.toLocaleString("en-IN")} places, with every model's guess beside the
          spelling's.
        </p>
        <p>
          <button type="button" className="button primary" onClick={onLookup}>
            Look up a town
          </button>
        </p>
      </Screen>
    </div>
  );
}

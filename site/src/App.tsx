import { useMemo, useState } from "react";
import { Credits } from "./components/Credits";
import { DotCanvas } from "./components/DotCanvas";
import { DotKey } from "./components/DotKey";
import { Limits } from "./components/Limits";
import { LookupBox } from "./components/LookupBox";
import { ModelSwitcher } from "./components/ModelSwitcher";
import { failedText, PromptCard, promptSummary, type PromptCardProps } from "./components/PromptCard";
import { Hero } from "./components/sections/Hero";
import { HowItWorks } from "./components/sections/HowItWorks";
import { Layers } from "./components/sections/Layers";
import { Scorecard } from "./components/sections/Scorecard";
import { States } from "./components/sections/States";
import { Tiers } from "./components/sections/Tiers";
import { ThemeToggle } from "./components/ThemeToggle";
import { useDots } from "./hooks/useDots";
import { useSiteData } from "./hooks/useSiteData";
import { SPELLING } from "./lib/data";
import { direction8, distanceKm, errorAt } from "./lib/describe";
import { typicalPlace } from "./lib/example";
import { shortName } from "./lib/labels";
import { buildIndex } from "./lib/search";

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);
}

export function App() {
  const { places, models, states, failed } = useSiteData();
  const [chosen, setChosen] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const model = chosen || models[0]?.key || "";
  const { dots, missing } = useDots(places, [model, SPELLING]);

  const n = places?.id.length ?? 0;
  const index = useMemo(() => (places ? buildIndex(places) : null), [places]);
  const centre = useMemo(
    () => (places ? { lat: mean(places.lat), lon: mean(places.lon) } : null),
    [places],
  );
  const spelling = model === SPELLING;
  const current = models.find((m) => m.key === model) ?? null;
  const label = spelling ? "Spelling only" : current ? shortName(current.label) : "";
  const decoded = dots[model] ?? null;
  const spellingDots = dots[SPELLING] ?? null;
  // The example is the model's median-gain place over spelling only. If the spelling file fails,
  // it is the model's median-error place and the card says so; if the chosen file itself fails,
  // the card says that in its place.
  const spellingFailed = missing.has(SPELLING);
  const chosenFailed = missing.has(model);
  const example = useMemo(
    () => (places ? typicalPlace(places, decoded, spellingFailed ? decoded : spellingDots) : null),
    [places, decoded, spellingDots, spellingFailed],
  );
  // The lowest dev error of any layer of any model: the card's layer bars share this scale.
  const scaleBest = useMemo(() => {
    const all = models.flatMap((m) => m.layers.filter((v): v is number => v !== null));
    return all.length ? Math.min(...all) : null;
  }, [models]);
  const row = selected ?? example;
  // Below the hero, spelling only has no layers or states of its own: those sections keep a model.
  const sectionModel = spelling || !current ? (models[0]?.key ?? "") : current.key;

  if (failed) {
    return (
      <main className="page">
        <h1>Where does AI think your town is?</h1>
        <p role="alert">The data did not load ({failed}). Reload the page to try again.</p>
      </main>
    );
  }

  const cardProps: PromptCardProps | null =
    places && row !== null
      ? {
          name: places.name[row],
          where: `${places.state[row]}, ${places.tier[row]}`,
          modelLabel: spelling || !current ? null : shortName(current.label),
          layers: spelling || !current ? [] : current.layers,
          bestLayer: current?.best_layer ?? 0,
          devSpelling: current?.layers_floor_km ?? null,
          scaleBest,
          guess: errorAt(places, decoded, row),
          spelling: errorAt(places, spellingDots, row),
          guessFailed: chosenFailed,
          spellingFailed,
          centre: centre
            ? {
                km: distanceKm(places.lat[row], places.lon[row], centre.lat, centre.lon),
                direction: direction8(places.lat[row], places.lon[row], centre.lat, centre.lon),
              }
            : null,
          example: selected !== null ? null : spelling || spellingFailed ? "error" : "gain",
        }
      : null;

  const failNote = chosenFailed ? failedText(spelling || !current ? null : shortName(current.label)) : "";

  // One live region that stays in the page while the card swaps between loading and loaded, so
  // screen readers hear each new place (the card itself is drawn and hidden from them).
  const card = (
    <>
      <p className="visually-hidden" aria-live="polite">
        {cardProps ? promptSummary(cardProps) : failNote}
      </p>
      {cardProps ? (
        <PromptCard {...cardProps} />
      ) : failNote ? (
        <div className="prompt-card failed" aria-hidden="true">
          <p>{failNote}</p>
        </div>
      ) : (
        <div className="prompt-card loading" aria-busy="true">
          <p className="pc-prompt">
            <span className="pc-prompt-text">In India, there is a place called</span>
            <span className="pc-caret" />
          </p>
        </div>
      )}
    </>
  );

  return (
    <>
      <header className="topbar">
        <ThemeToggle />
      </header>
      <main className="page">
        <Hero
          places={n}
          models={models.length}
          lookup={<LookupBox index={index} total={n} onSelect={setSelected} />}
          card={card}
          canvas={
            <>
              <DotKey spelling={spelling} label={label} />
              <div className="canvas-panel">
                {places ? (
                  <DotCanvas
                    lat={places.lat}
                    lon={places.lon}
                    // Held back until the example is known, so the marker arrives with the dots
                    // and a late spelling file cannot restart the opening bloom.
                    decoded={row !== null ? decoded : null}
                    tone={spelling ? "spelling" : "decoded"}
                    selected={row}
                    label={`Scatter plot of ${n.toLocaleString("en-IN")} places in India. Grey rings: real positions. ${
                      spelling ? "Blue dots: where the spelling-only guess" : `Gold dots: where the decoder reading ${label}`
                    } puts them.`}
                  />
                ) : (
                  <div className="canvas-wrap loading" aria-busy="true">
                    Loading places…
                  </div>
                )}
              </div>
            </>
          }
          switcher={
            models.length > 0 && (
              <ModelSwitcher models={models} value={model} missing={missing} onChange={setChosen} />
            )
          }
        />
        <Scorecard models={models} />
        <Tiers models={models} />
        <Layers models={models} selected={sectionModel} onSelect={setChosen} />
        <States models={models} states={states} selected={sectionModel} onSelect={setChosen} />
        <Limits total={n} />
        <HowItWorks />
        <Credits models={models} />
      </main>
    </>
  );
}

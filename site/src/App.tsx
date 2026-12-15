import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { answerSummary, ExampleAnswer } from "./components/ExampleAnswer";
import { Limits } from "./components/Limits";
import { LookupBox } from "./components/LookupBox";
import { ModelPicker } from "./components/ModelPicker";
import { Opening } from "./components/Opening";
import { HowItWorks } from "./components/sections/HowItWorks";
import { byGain } from "./components/sections/rows";
import { States } from "./components/sections/States";
import { ModelTable, TierTable } from "./components/ScoreTable";
import { SiteFooter } from "./components/SiteFooter";
import { Sky } from "./components/Sky";
import { Story } from "./components/story/Story";
import { TownCard } from "./components/TownCard";
import { useActiveStep } from "./hooks/useActiveStep";
import { useDots } from "./hooks/useDots";
import { useSiteData } from "./hooks/useSiteData";
import { SPELLING } from "./lib/data";
import { errorAt } from "./lib/describe";
import { typicalPlace } from "./lib/example";
import { shortName, tierPlural } from "./lib/labels";
import { buildIndex } from "./lib/search";
import { shareImage } from "./lib/shareImage";
import type { Tone } from "./lib/skyRenderer";
import { skyMode, tierMask } from "./lib/story";
import { failedText, formatHash, imageWords, modelLine, parseHash, placeLine, spellingLine } from "./lib/town";

/** Real places the opening's prompt types before it settles on the example, north to south. */
const OPENING_NAMES = ["Leh", "Jaisalmer", "Shillong", "Munnar", "Port Blair"];

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function App() {
  const { places, models, states, failed } = useSiteData();
  const [chosen, setChosen] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [introDone, setIntroDone] = useState(false);
  const [wantAll, setWantAll] = useState(false);
  const [animate] = useState(() => !reducedMotion());
  const model = chosen || models[0]?.key || "";
  const keys = useMemo(
    () => (wantAll ? [model, SPELLING, ...models.map((m) => m.key)] : [model, SPELLING]),
    [wantAll, model, models],
  );
  const { dots, missing } = useDots(places, keys);

  const n = places?.id.length ?? 0;
  const index = useMemo(() => (places ? buildIndex(places) : null), [places]);
  const spelling = model === SPELLING;
  const current = models.find((m) => m.key === model) ?? null;
  const decoded = dots[model] ?? null;
  const spellingDots = dots[SPELLING] ?? null;
  const spellingFailed = missing.has(SPELLING);
  const example = useMemo(
    () => (places ? typicalPlace(places, decoded, spellingFailed ? decoded : spellingDots) : null),
    [places, decoded, spellingDots, spellingFailed],
  );
  const shown = picked ?? (introDone ? example : null);
  const names = useMemo(
    () => (places ? OPENING_NAMES.filter((name) => places.name.includes(name)) : []),
    [places],
  );
  // The prompt names the town on show: the example, or the visitor's pick, typed afresh.
  const promptRow = picked ?? example;
  const promptName = places && promptRow !== null ? places.name[promptRow] : null;

  // The story under the opening: the screen across the middle of the window sets the sky.
  const step = useActiveStep(models.length > 0);
  const stepRef = useRef(step);
  stepRef.current = step;
  const mode = skyMode(step);
  const inStory = step !== "opening";
  const storyModel = current ?? models[0] ?? null;
  const storyDots = storyModel ? (dots[storyModel.key] ?? null) : null;
  const storySpelling = inStory && mode.use === "spelling" && spellingDots !== null;
  const skyPositions = inStory ? (storySpelling ? spellingDots : storyDots) : decoded;
  const skyTone: Tone = inStory ? (storySpelling ? "spelling" : "ai") : spelling ? "spelling" : "ai";
  const emphasisTier = inStory ? mode.emphasis : null;
  const emphasis = useMemo(
    () => (places && emphasisTier ? tierMask(places.tier, emphasisTier) : null),
    [places, emphasisTier],
  );

  // A shared link opens on its town and model.
  useEffect(() => {
    if (!places || !models.length) return;
    const link = parseHash(window.location.hash);
    if (link.model && (link.model === SPELLING || models.some((m) => m.key === link.model))) setChosen(link.model);
    if (link.town !== null) {
      const row = places.id.indexOf(link.town);
      if (row >= 0) {
        setPicked(row);
        setWantAll(true);
      }
    }
  }, [places, models]);

  // The address follows the visitor's town and model, so a copied address reopens them.
  useEffect(() => {
    if (!places) return;
    const hash = formatHash({ town: picked !== null ? places.id[picked] : null, model: chosen || null });
    window.history.replaceState(null, "", hash || window.location.pathname + window.location.search);
  }, [places, picked, chosen]);

  // Once the lights are on, fetch every model, for the town card's ranking.
  useEffect(() => {
    if (!introDone) return;
    const t = window.setTimeout(() => setWantAll(true), 300);
    return () => window.clearTimeout(t);
  }, [introDone]);

  const reveal = useRef(false);
  const pick = useCallback((row: number) => {
    setPicked(row);
    setWantAll(true);
    reveal.current = true;
  }, []);

  // After a pick, the town's card comes into view. Wide screens: the whole card, its Save image and
  // Share buttons too, beside the sky. Phones: the top of the page from further down, so the dot's
  // flight shows above the card (a card scrolled into view would cover it).
  useEffect(() => {
    if (!reveal.current || picked === null) return;
    reveal.current = false;
    const behavior = animate ? "smooth" : "auto";
    if (window.matchMedia("(min-width: 900px)").matches) {
      document.querySelector(".answer-slot .town")?.scrollIntoView({ block: "nearest", behavior });
    } else if (stepRef.current !== "opening") {
      window.scrollTo({ top: 0, behavior });
    }
  }, [picked, animate]);

  const lookUp = useCallback(() => {
    document.querySelector<HTMLInputElement>(".search-slot input")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: animate ? "smooth" : "auto" });
  }, [animate]);

  const saveImage = useCallback(async () => {
    if (!places || picked === null || !decoded) return;
    const guess = errorAt(places, decoded, picked);
    const label = spelling ? null : current ? shortName(current.label) : undefined;
    if (!guess || label === undefined) return;
    const words = imageWords(label, places.name[picked], guess, errorAt(places, spellingDots, picked), spellingFailed);
    const blob = await shareImage({
      places,
      positions: decoded,
      row: picked,
      words,
      colours: {
        night: token("--night"),
        ink: token("--ink"),
        soft: token("--ink-soft"),
        real: token("--sky-real"),
        ai: token(spelling ? "--dot-spelling" : "--dot-ai"),
        spelling: token("--dot-spelling"),
      },
      site: window.location.host || "manchitra",
      font: '"Anek Latin Variable", system-ui, sans-serif',
    }).catch(() => null);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `manchitra-${places.name[picked].toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, [places, picked, decoded, spellingDots, spellingFailed, spelling, current]);

  if (failed) {
    return (
      <main className="page">
        <h1>India, as an AI remembers it.</h1>
        <p role="alert">The data did not load ({failed}). Reload the page to try again.</p>
      </main>
    );
  }

  const label = spelling ? "Spelling only" : current ? shortName(current.label) : "";
  const modelLabel = spelling ? null : label;
  const skyName = inStory ? (storyModel ? shortName(storyModel.label) : "") : label;
  const skySpelling = skyTone === "spelling";
  const lit = emphasisTier ? `${tierPlural(emphasisTier)}, read from inside` : "Read from inside";
  // While the sky's dots are on their way, or after their file failed, the sky shows no lights
  // (lib/skyRenderer.ts) and the key and label say so, never naming lights that are not there.
  const skyFailed = missing.has(inStory ? (storySpelling ? SPELLING : (storyModel?.key ?? "")) : model);
  const skyWait = skyPositions ? null : modelLine(skySpelling ? null : skyName || "the AI", "", null, skyFailed);
  const waitName = skySpelling ? "Spelling only" : skyName || "the AI";
  const waitShort = skyFailed ? `${waitName} did not load` : `Loading ${waitName}…`;
  const dim = inStory && mode.dim;
  const guessFailed = missing.has(model);
  // What the answer slot holds, and what the live region says: the chosen dots failing, the
  // visitor's town, or the page's own example once the lights are on.
  let answer: ReactNode = null;
  let announce = "";
  if (places && guessFailed) {
    announce = failedText(modelLabel);
    answer = <p className="answer-failed">{announce}</p>;
  } else if (places && picked !== null) {
    const name = places.name[picked];
    const first = modelLine(modelLabel, name, errorAt(places, decoded, picked), guessFailed);
    announce = `${name}, ${placeLine(places, picked).toLowerCase()}. ${first}${
      spelling ? "" : ` ${spellingLine(errorAt(places, spellingDots, picked), spellingFailed)}`
    }`;
    answer = (
      <TownCard
        places={places}
        row={picked}
        model={spelling ? null : current}
        models={models}
        dots={dots}
        missing={missing}
        onClose={() => setPicked(null)}
        onSaveImage={saveImage}
      />
    );
  } else if (places && example !== null && introDone) {
    const p = {
      name: places.name[example],
      modelLabel,
      guess: errorAt(places, decoded, example),
      guessFailed,
      spelling: errorAt(places, spellingDots, example),
      spellingFailed,
      how: spelling ? ("spelling" as const) : spellingFailed ? ("error" as const) : ("gain" as const),
    };
    announce = answerSummary(p);
    answer = <ExampleAnswer {...p} />;
  }

  return (
    <>
      <div className="stage-wrap">
        <div className="stage">
          {places && (
            <Sky
              places={places}
              positions={skyPositions}
              tone={skyTone}
              alt={inStory || spelling ? null : spellingDots}
              floor={spellingDots}
              floorFailed={spellingFailed}
              selected={mode.marks ? shown : null}
              emphasis={emphasis}
              dim={dim}
              label={`${n.toLocaleString("en-IN")} places in India as points of light. Faint points: where the places are. ${
                skyWait ??
                (skySpelling
                  ? "Blue lights: the spelling-only guess."
                  : `Gold lights: where ${skyName} puts them, read from inside the model.`)
              }`}
              onPick={pick}
              onIntroDone={() => setIntroDone(true)}
            />
          )}
          <p className={dim ? "sky-key dim" : "sky-key"} aria-hidden="true">
            <span>
              <span className={skySpelling ? "key key-spelling" : "key key-ai"} />
              <span className="long">
                {skyWait
                  ? skyWait.replace(/\.$/, "")
                  : skySpelling
                    ? "Guessed from the spelling alone"
                    : `${lit} ${skyName || "the AI"}`}
              </span>
              <span className="short">
                {skyWait ? waitShort : skySpelling ? "Spelling-only guesses" : `${lit} ${skyName || "the AI"}`}
              </span>
            </span>
            <span>
              <span className="key key-real" />
              <span className="long">Where the places really are</span>
              <span className="short">Real places</span>
            </span>
          </p>
        </div>
        <div className="stage-content">
          <Opening
            names={names}
            finalName={promptName}
            animate={animate}
            townOpen={picked !== null}
            answer={answer}
            announce={announce}
            lookup={<LookupBox index={index} total={n} onSelect={pick} />}
            switcher={
              models.length > 0 && <ModelPicker models={models} value={model} missing={missing} onChange={setChosen} />
            }
            total={n}
            models={models.length}
          />
          <Story
            models={models}
            model={storyModel}
            total={n}
            missing={missing}
            onSelect={setChosen}
            onLookup={lookUp}
          />
        </div>
      </div>
      <main className="page">
        <Limits total={n} />
        {models.length > 0 && (
          <details className="method" id="method">
            <summary>How we tested, and every number</summary>
            <HowItWorks />
            <section className="section" aria-labelledby="numbers-title">
              <h2 id="numbers-title">Every number, beside the spelling</h2>
              <ModelTable models={byGain(models)} />
              <TierTable models={byGain(models)} />
            </section>
            <States models={models} states={states} selected={storyModel?.key ?? ""} onSelect={setChosen} />
          </details>
        )}
      </main>
      <SiteFooter places={places} models={models} total={n} onLookup={lookUp} />
    </>
  );
}

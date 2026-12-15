import { useEffect, useRef, useState, type PointerEvent } from "react";
import { errorAt } from "../lib/describe";
import type { PlacesJson } from "../lib/data";
import { durationMs } from "../lib/motion";
import { SkyRenderer, type SkyColours, type Tone } from "../lib/skyRenderer";
import { hoverLines } from "../lib/town";

interface Props {
  places: PlacesJson;
  positions: Float32Array | null;
  tone: Tone;
  alt: Float32Array | null;
  /** Spelling only's dots, for the hover label's second line (R3), whatever the sky shows. */
  floor: Float32Array | null;
  floorFailed: boolean;
  selected: number | null;
  emphasis?: Uint8Array | null;
  /** Fade the sky back while a chart has the screen. */
  dim?: boolean;
  label: string;
  onPick: (row: number) => void;
  onIntroDone: () => void;
}

export function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** A CSS colour as red, green and blue, read back from a 2D context so any CSS syntax works. */
export function rgbOf(colour: string): [number, number, number] {
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return [0, 0, 0];
  probe.fillStyle = "#000";
  probe.fillStyle = colour;
  const s = String(probe.fillStyle);
  if (s.startsWith("#") && s.length === 7) {
    return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as [number, number, number];
  }
  const m = s.match(/[\d.]+/g) ?? ["0", "0", "0"];
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}

/** The full-screen sky behind the opening and the story (lib/skyRenderer.ts). */
export function Sky({
  places,
  positions,
  tone,
  alt,
  floor,
  floorFailed,
  selected,
  emphasis = null,
  dim = false,
  label,
  onPick,
  onIntroDone,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<SkyRenderer | null>(null);
  const done = useRef(onIntroDone);
  done.current = onIntroDone;
  const [tip, setTip] = useState<{ x: number; y: number; row: number } | null>(null);

  useEffect(() => {
    const c = canvas.current;
    const el = wrap.current;
    if (!c || !el) return;
    const colours: SkyColours = {
      night: token("--night"),
      real: rgbOf(token("--sky-real")),
      ai: rgbOf(token("--dot-ai")),
      aiCore: rgbOf(token("--dot-ai-core")),
      spelling: rgbOf(token("--dot-spelling")),
      spellingCore: rgbOf(token("--dot-spelling-core")),
      flash: rgbOf(token("--dot-flash")),
    };
    const r = new SkyRenderer(c, colours, {
      introMs: durationMs(token("--intro")),
      travelMs: durationMs(token("--travel")),
      selectMs: durationMs(token("--select")),
    });
    r.onIntroDone = () => done.current();
    renderer.current = r;
    const ro = new ResizeObserver(([entry]) => {
      r.resize(Math.floor(entry.contentRect.width), Math.floor(entry.contentRect.height));
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      r.destroy();
      renderer.current = null;
    };
  }, []);

  useEffect(() => {
    renderer.current?.set({ lat: places.lat, lon: places.lon, positions, tone, alt, selected, emphasis });
  }, [places, positions, tone, alt, selected, emphasis]);

  // A dimmed sky sits behind a chart: no hover, no picks.
  useEffect(() => {
    if (!dim) return;
    renderer.current?.setHover(null);
    setTip(null);
  }, [dim]);

  function at(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  function onMove(e: PointerEvent<HTMLCanvasElement>) {
    if (dim || e.pointerType !== "mouse" || !renderer.current) return;
    const p = at(e);
    const row = renderer.current.hit(p.x, p.y, 12);
    renderer.current.setHover(row);
    setTip(row === null ? null : { ...p, row });
  }

  function onLeave() {
    renderer.current?.setHover(null);
    setTip(null);
  }

  function onClick(e: PointerEvent<HTMLCanvasElement>) {
    if (dim || !renderer.current) return;
    const p = at(e);
    const row = renderer.current.hit(p.x, p.y, e.pointerType === "mouse" ? 12 : 22);
    if (row !== null) onPick(row);
  }

  const miss = tip ? errorAt(places, positions, tip.row) : null;
  const lines = tip && miss ? hoverLines(miss, errorAt(places, floor, tip.row), floorFailed, tone === "spelling") : null;
  return (
    <div ref={wrap} className={dim ? "sky dim" : "sky"}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onClick={onClick}
        style={{ cursor: tip ? "pointer" : "default" }}
      />
      {tip && lines && (
        <div className="sky-tip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
          <strong>{places.name[tip.row]}</strong>
          {lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      )}
    </div>
  );
}

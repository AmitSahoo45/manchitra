import { useEffect, useRef, useState } from "react";
import { bloomAt, bloomDelays } from "../lib/bloom";
import { durationMs } from "../lib/motion";
import { clampToView, linearCoefficients, type View } from "../lib/projection";
import { coverageToPixels, discMask, overTable, squareSide, stampDiscs, stampDots } from "../lib/stamp";

interface Props {
  lat: number[];
  lon: number[];
  /** Decoded positions, (latitude, longitude) pairs in place order; null while loading. */
  decoded: Float32Array | null;
  /** Gold for a model's dots, blue for the spelling-only guess. */
  tone: "decoded" | "spelling";
  selected: number | null;
  label: string;
}

const PADDING = 14;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** A CSS colour as red, green and blue, read back from a 2D context so any CSS syntax works. */
function rgbOf(colour: string): [number, number, number] {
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

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * Real places as grey rings, decoded places as gold (or, for spelling only, blue) discs; no map,
 * no outline (rule R1). The first dots bloom out from the middle of all places; later changes of
 * model make each dot travel. Both are off under reduced motion.
 */
export function DotCanvas({ lat, lon, decoded, tone, selected, label }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef<Float32Array | null>(null);
  const bloomed = useRef(false);
  // The rings of the real places, drawn once per size, data and theme; every frame copies them.
  // Their pixels are read back once, when the first frame in motion needs them.
  const rings = useRef<{ key: unknown[]; layer: HTMLCanvasElement; pixels: Uint32Array | null } | null>(null);
  // The dots at rest, as anti-aliased discs, drawn once per set of dots, size, theme and colour:
  // picking a place then redraws only the marker, not 18,000 dots.
  const discs = useRef<{ key: unknown[]; layer: HTMLCanvasElement } | null>(null);
  const [size, setSize] = useState(0);
  const [theme, setTheme] = useState(0);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setSize(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const bump = () => setTheme((t) => t + 1);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", bump);
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", bump);
    };
  }, []);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || size === 0) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size * dpr);
    c.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const view: View = { width: size, height: size, padding: PADDING };
    // Each frame moves 18,000 dots with two multiply-adds apiece, with no object per dot.
    const { ax, bx, ay, by } = linearCoefficients(view);
    const n = lat.length;
    const rx = new Float32Array(n);
    const ry = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      rx[i] = ax * lon[i] + bx;
      ry[i] = ay * lat[i] + by;
    }
    const lo = PADDING;
    const hi = size - PADDING;
    const colour = {
      real: token("--dot-real"),
      decoded: token(tone === "spelling" ? "--dot-spelling" : "--dot-decoded"),
      fg: token("--fg"),
      bg: token("--surface"),
      line: token("--line"),
    };
    const r = size < 480 ? 1.1 : 1.5;
    const key = [size, dpr, theme, lat, lon];
    let cached = rings.current;
    if (!cached || !cached.key.every((v, i) => v === key[i])) {
      const layer = document.createElement("canvas");
      layer.width = c.width;
      layer.height = c.height;
      const lctx = layer.getContext("2d");
      if (lctx) {
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lctx.globalAlpha = 0.85; // 3:1 on the white canvas with --dot-real
        lctx.strokeStyle = colour.real;
        lctx.lineWidth = 0.8;
        lctx.beginPath();
        for (let i = 0; i < n; i++) {
          lctx.moveTo(rx[i] + r, ry[i]);
          lctx.arc(rx[i], ry[i], r, 0, 2 * Math.PI);
        }
        lctx.stroke();
      }
      cached = { key, layer, pixels: null };
      rings.current = cached;
    }
    const ringLayer = cached;
    const layer = ringLayer.layer;

    // The dots at rest as one layer of discs (lib/stamp.ts), opaque, laid over the rings at 0.45:
    // the look of one filled path of circles, without asking the canvas to fill 18,000 of them.
    // Off-canvas dots are left out; only the selected place gets an edge marker.
    const stampView = { width: c.width, height: c.height, dpr, side: 0, lo, hi };
    const discLayer = (pos: Float32Array): HTMLCanvasElement => {
      const dkey = [pos, size, dpr, theme, tone];
      const have = discs.current;
      if (have && have.key.every((v, i) => v === dkey[i])) return have.layer;
      const out = document.createElement("canvas");
      out.width = c.width;
      out.height = c.height;
      const octx = out.getContext("2d");
      if (octx) {
        const cov = new Uint8Array(c.width * c.height);
        stampDiscs(cov, pos, { ax, bx, ay, by }, stampView, discMask(r * dpr));
        const img = octx.createImageData(c.width, c.height);
        coverageToPixels(cov, new Uint32Array(img.data.buffer), rgbOf(colour.decoded));
        octx.putImageData(img, 0, 0);
      }
      discs.current = { key: dkey, layer: out };
      return out;
    };

    // At rest: the rings, then the dots.
    const draw = (pos: Float32Array | null, focus = true) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(layer, 0, 0);
      if (pos) {
        ctx.globalAlpha = 0.45;
        ctx.drawImage(discLayer(pos), 0, 0);
        ctx.globalAlpha = 1;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (focus) mark(pos);
    };

    // In motion: each dot a small square written straight into a pixel buffer over the rings'
    // pixels (lib/stamp.ts). Far cheaper per frame than a canvas path on a slow phone, and at 2 to
    // 8 device pixels across, with the area of the disc it settles into, a square in motion looks
    // like that circle.
    let moving: { img: ImageData; out: Uint32Array; over: Uint32Array } | null = null;
    const side = squareSide(r, dpr);
    const drawMoving = (pos: Float32Array, focus: boolean) => {
      if (!ringLayer.pixels) {
        const lctx = layer.getContext("2d");
        const data = lctx?.getImageData(0, 0, layer.width, layer.height).data;
        ringLayer.pixels = new Uint32Array(data ? data.buffer : new ArrayBuffer(layer.width * layer.height * 4));
      }
      if (!moving) {
        const img = ctx.createImageData(c.width, c.height);
        moving = {
          img,
          out: new Uint32Array(img.data.buffer),
          over: overTable(rgbOf(colour.real), rgbOf(colour.decoded), 0.45),
        };
      }
      stampDots(
        moving.out,
        ringLayer.pixels,
        pos,
        { ax, bx, ay, by },
        { ...stampView, side },
        moving.over,
      );
      ctx.putImageData(moving.img, 0, 0);
      if (focus) mark(pos);
    };

    // The chosen place: a ring on its real position, a line to its dot, and the dot itself (or an
    // edge marker when the dot lies off the canvas).
    function mark(pos: Float32Array | null) {
      if (selected === null || !ctx) return;
      const real = { x: rx[selected], y: ry[selected] };
      if (pos) {
        const raw = { x: ax * pos[2 * selected + 1] + bx, y: ay * pos[2 * selected] + by };
        const p = clampToView(raw, view);
        ctx.strokeStyle = colour.line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(real.x, real.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = colour.decoded;
        ctx.strokeStyle = colour.bg;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (p.clipped) {
          // Edge marker: a triangle at the border, pointing to where the dot lies off canvas.
          const a = Math.atan2(raw.y - p.y, raw.x - p.x);
          const tip = { x: p.x + 9 * Math.cos(a), y: p.y + 9 * Math.sin(a) };
          ctx.moveTo(tip.x, tip.y);
          ctx.lineTo(p.x + 7 * Math.cos(a + 2.4), p.y + 7 * Math.sin(a + 2.4));
          ctx.lineTo(p.x + 7 * Math.cos(a - 2.4), p.y + 7 * Math.sin(a - 2.4));
          ctx.closePath();
        } else {
          ctx.arc(p.x, p.y, 6, 0, 2 * Math.PI);
        }
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = colour.fg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(real.x, real.y, 7, 0, 2 * Math.PI);
      ctx.stroke();
    }

    const from = shown.current;
    let frame = 0;
    const bloom = durationMs(token("--bloom"));
    if (decoded && !from && !bloomed.current && bloom > 0) {
      // The first dots grow out of the middle of all places, each on its own short delay. Marked as
      // done on its first frame, so a run cancelled before it starts (React's double effect in
      // development) does not use up the bloom.
      let clat = 0;
      let clon = 0;
      for (let i = 0; i < n; i++) {
        clat += lat[i];
        clon += lon[i];
      }
      clat /= Math.max(n, 1);
      clon /= Math.max(n, 1);
      const cur = new Float32Array(decoded.length);
      const delays = bloomDelays(n);
      const start = performance.now();
      const grow = (now: number) => {
        bloomed.current = true;
        const t = Math.min(1, (now - start) / bloom);
        for (let i = 0; i < n; i++) {
          const k = bloomAt(t, delays[i]);
          cur[2 * i] = clat + (decoded[2 * i] - clat) * k;
          cur[2 * i + 1] = clon + (decoded[2 * i + 1] - clon) * k;
        }
        shown.current = t < 1 ? cur : decoded;
        if (t < 1) {
          drawMoving(cur, false);
          frame = requestAnimationFrame(grow);
        } else {
          draw(decoded);
        }
      };
      frame = requestAnimationFrame(grow);
      return () => cancelAnimationFrame(frame);
    }
    bloomed.current = bloomed.current || decoded !== null;
    const travel = durationMs(token("--travel"));
    if (!decoded || !from || from.length !== decoded.length || from === decoded || travel === 0) {
      shown.current = decoded;
      draw(decoded);
      return;
    }
    const cur = new Float32Array(decoded.length);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / travel);
      const k = easeOut(t);
      for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (decoded[i] - from[i]) * k;
      shown.current = t < 1 ? cur : decoded;
      if (t < 1) {
        drawMoving(cur, true);
        frame = requestAnimationFrame(step);
      } else {
        draw(decoded);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [size, lat, lon, decoded, tone, selected, theme]);

  return (
    <div ref={wrap} className="canvas-wrap">
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        style={{ width: size, height: size }}
      />
    </div>
  );
}

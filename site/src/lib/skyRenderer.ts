// The sky: one full-screen canvas of 18,802 places. Real positions are faint cream points; where a
// model (or spelling only) puts each place is a gold (or blue) light. No map of any kind (rule R1):
// the only lines drawn join one picked or hovered place's real position to its guess.
//
// Frames in motion (the opening, dots travelling between models) are written straight into a
// pixel buffer (lib/stamp.ts). Frames at rest are cached layers: the faint points, a field of
// light shown through a colour ramp (lib/light.ts, so crowded regions glow the way a city's lights
// do at night) and crisp cores added on top.
import { fitCoefficients, skyRect, type Coefficients } from "./fit";
import { accumulate, emphasisBoost, exposureFor, gaussKernel, lightSizes, quantile, ramp, toneMap } from "./light";
import { buildGrid, litCount, nearest, onsetOrder, type Grid } from "./sky";
import { coverageToPixels, discMask, overTable, squareSide, stampDiscs, stampDots, stampInto } from "./stamp";

export type Tone = "ai" | "spelling";

export interface SkyColours {
  night: string;
  real: [number, number, number];
  ai: [number, number, number];
  aiCore: [number, number, number];
  spelling: [number, number, number];
  spellingCore: [number, number, number];
  flash: [number, number, number];
}

export interface SkyTimes {
  introMs: number;
  travelMs: number;
  selectMs: number;
}

export interface SkyState {
  lat: number[];
  lon: number[];
  /** Where the coloured dots sit: (latitude, longitude) pairs in place order. */
  positions: Float32Array | null;
  tone: Tone;
  /** Spelling only's positions, for the picked place's second trail; null for none. */
  alt: Float32Array | null;
  selected: number | null;
  /** 1 for a dot drawn bright, 0 for one drawn faint; null for all bright. */
  emphasis: Uint8Array | null;
}

const FLASH = 0.035; // how long a new light stays large and bright, as a share of the opening
const PULSE_MS = 1800;
/** The level of the colour ramp at which the real places' most crowded pixels would show. */
const EXPOSURE_LEVEL = 0.62;
/** How bright a faint (not emphasised) place's light is, beside a bright one's 1. */
const FAINT_WEIGHT = 0.15;

function towardWhite([r, g, b]: [number, number, number], f: number): [number, number, number] {
  return [Math.round(r + (255 - r) * f), Math.round(g + (255 - g) * f), Math.round(b + (255 - b) * f)];
}

/** The colours a field of light runs through: clear, the light's colour, its core, then white-hot. */
function lightRamp(base: [number, number, number], core: [number, number, number]): Uint32Array {
  return ramp([
    { at: 0, rgb: base, a: 0 },
    { at: 0.1, rgb: base, a: 0.4 },
    { at: 0.4, rgb: core, a: 0.85 },
    { at: 0.75, rgb: towardWhite(core, 0.45), a: 1 },
    { at: 1, rgb: towardWhite(core, 0.8), a: 1 },
  ]);
}

function rgba([r, g, b]: [number, number, number], a: number): string {
  return `rgba(${r},${g},${b},${a})`;
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function layerCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export class SkyRenderer {
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private k: Coefficients = { ax: 0, bx: 0, ay: 0, by: 0 };
  private state: SkyState = {
    lat: [],
    lon: [],
    positions: null,
    tone: "ai",
    alt: null,
    selected: null,
    emphasis: null,
  };
  private hover: number | null = null;
  private shown: Float32Array | null = null;
  private introPending: boolean;
  private intro: { start: number; sorted: Float32Array; order: Uint32Array; onset: Float32Array } | null = null;
  private travel: { from: Float32Array; to: Float32Array; start: number; cur: Float32Array } | null = null;
  private select: { row: number; start: number } | null = null;
  private glowIn: number | null = null;
  /** When the lights began to fade out because the chosen dots are not here; null while lit. */
  private hidden: number | null = null;
  private realLayer: { key: unknown[]; canvas: HTMLCanvasElement; pixels: Uint32Array } | null = null;
  private restLayer: { key: unknown[]; halo: HTMLCanvasElement; core: HTMLCanvasElement } | null = null;
  private exposure: { key: unknown[]; value: number } | null = null;
  /** The last frame in motion, faded out as the lights at rest fade in. */
  private fadeFrom: HTMLCanvasElement | null = null;
  private moving: { img: ImageData; out: Uint32Array } | null = null;
  private grid: { key: unknown[]; grid: Grid; xs: Float32Array; ys: Float32Array } | null = null;
  private frame = 0;
  private running = false;
  onIntroDone: (() => void) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private colours: SkyColours,
    private times: SkyTimes,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2D canvas");
    this.ctx = ctx;
    this.introPending = times.introMs > 0;
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.running = false;
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.k = fitCoefficients(skyRect(w, h));
    this.moving = null;
    this.schedule();
  }

  set(next: SkyState): void {
    const prev = this.state;
    this.state = next;
    const now = performance.now();
    if (next.positions && next.positions !== prev.positions) {
      if (this.hidden !== null) {
        // Back from no lights: the new ones glow in where they are, with no flight from lights
        // that belonged to another model.
        this.hidden = null;
        this.fadeFrom = null;
        this.shown = next.positions;
        this.glowIn = now;
      } else if (!this.shown) {
        if (this.introPending) {
          this.introPending = false;
          const { order, onset } = onsetOrder(next.lat.length);
          const sorted = new Float32Array(next.positions.length);
          for (let j = 0; j < order.length; j++) {
            sorted[2 * j] = next.positions[2 * order[j]];
            sorted[2 * j + 1] = next.positions[2 * order[j] + 1];
          }
          this.intro = { start: now, sorted, order, onset };
        } else {
          this.onIntroDone?.();
        }
        this.shown = next.positions;
      } else if (this.times.travelMs > 0 && !this.intro) {
        const from = this.travel ? this.travel.cur.slice() : this.shown;
        this.travel = { from, to: next.positions, start: now, cur: new Float32Array(next.positions.length) };
        this.shown = next.positions;
      } else {
        this.shown = next.positions;
        if (this.intro) this.intro.sorted = this.reorder(next.positions, this.intro.order);
      }
    }
    if (!next.positions && prev.positions && this.shown && !this.intro && this.hidden === null) this.hide(now);
    if (next.selected !== prev.selected) {
      this.select = next.selected === null ? null : { row: next.selected, start: now };
    }
    // Same places, new colour or emphasis: fade from the frame on screen to the new lights.
    const relit = next.positions === prev.positions && (next.tone !== prev.tone || next.emphasis !== prev.emphasis);
    if (
      relit &&
      this.shown &&
      this.hidden === null &&
      !this.intro &&
      !this.travel &&
      this.times.travelMs > 0 &&
      this.canvas.width > 0
    ) {
      const snap = layerCanvas(this.canvas.width, this.canvas.height);
      snap.getContext("2d")?.drawImage(this.canvas, 0, 0);
      this.fadeFrom = snap;
      this.glowIn = now;
    }
    this.schedule();
  }

  /**
   * The chosen dots are on their way, or their file failed: the lights on show belong to another
   * model, so they fade out, and the sky never shows one model's lights under another's name.
   */
  private hide(now: number): void {
    this.travel = null;
    this.glowIn = null;
    this.fadeFrom = null;
    if (this.times.travelMs > 0 && this.canvas.width > 0) {
      const snap = layerCanvas(this.canvas.width, this.canvas.height);
      snap.getContext("2d")?.drawImage(this.canvas, 0, 0);
      this.fadeFrom = snap;
    }
    this.hidden = now;
  }

  setHover(row: number | null): void {
    if (row === this.hover) return;
    this.hover = row;
    this.schedule();
  }

  /** The place whose dot is nearest to (x, y) CSS pixels, within `radius`. */
  hit(x: number, y: number, radius: number): number | null {
    const pos = this.shown;
    if (!pos || this.intro || this.hidden !== null) return null;
    const key = [pos, this.w, this.h];
    if (!this.grid || !this.grid.key.every((v, i) => v === key[i])) {
      const n = pos.length >> 1;
      const xs = new Float32Array(n);
      const ys = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        xs[i] = this.k.ax * pos[2 * i + 1] + this.k.bx;
        ys[i] = this.k.ay * pos[2 * i] + this.k.by;
      }
      this.grid = { key, grid: buildGrid(xs, ys, this.w, this.h, 16), xs, ys };
    }
    const row = nearest(this.grid.grid, this.grid.xs, this.grid.ys, x, y, radius);
    if (row === null || !this.state.emphasis) return row;
    return this.state.emphasis[row] ? row : null;
  }

  /** Where a place's dot is drawn, in CSS pixels. */
  point(lat: number, lon: number): { x: number; y: number } {
    return { x: this.k.ax * lon + this.k.bx, y: this.k.ay * lat + this.k.by };
  }

  private reorder(pos: Float32Array, order: Uint32Array): Float32Array {
    const sorted = new Float32Array(pos.length);
    for (let j = 0; j < order.length; j++) {
      sorted[2 * j] = pos[2 * order[j]];
      sorted[2 * j + 1] = pos[2 * order[j] + 1];
    }
    return sorted;
  }

  private schedule(): void {
    if (this.running || this.w === 0) return;
    this.running = true;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    const busy = this.render(now);
    if (busy) this.frame = requestAnimationFrame(this.tick);
    else this.running = false;
  };

  private stampView(side: number) {
    return { width: this.canvas.width, height: this.canvas.height, dpr: this.dpr, side, lo: -1e9, hi: 1e9 };
  }

  private real(): { canvas: HTMLCanvasElement; pixels: Uint32Array } {
    const key = [this.w, this.h, this.dpr, this.state.lat];
    if (this.realLayer && this.realLayer.key.every((v, i) => v === key[i])) return this.realLayer;
    const { lat, lon } = this.state;
    const n = lat.length;
    const pos = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      pos[2 * i] = lat[i];
      pos[2 * i + 1] = lon[i];
    }
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const cov = new Uint8Array(cw * ch);
    stampDiscs(cov, pos, this.k, this.stampView(0), discMask(0.85 * this.dpr));
    // Faint: the points carry the shape, the lights carry the story.
    for (let p = 0; p < cov.length; p++) cov[p] = (cov[p] * 0.34) | 0;
    const canvas = layerCanvas(cw, ch);
    const c = canvas.getContext("2d");
    const pixels = new Uint32Array(cw * ch);
    coverageToPixels(cov, pixels, this.colours.real);
    if (c) {
      const img = c.createImageData(cw, ch);
      new Uint32Array(img.data.buffer).set(pixels);
      c.putImageData(img, 0, 0);
    }
    this.realLayer = { key, canvas, pixels };
    return this.realLayer;
  }

  /** Light sizes for this screen: the places spread over the rectangle India is fitted into. */
  private sizes(): { core: number; sigma: number } {
    const r = skyRect(this.w, this.h);
    const area = Math.max(1, (r.width - 2 * r.padding) * (r.height - 2 * r.padding));
    return lightSizes(this.state.lat.length, area);
  }

  /** Each place's halo position on a field at half the canvas's resolution. */
  private halfPoints(pos: Float32Array, rows: Uint32Array, count: number): { xs: Float32Array; ys: Float32Array } {
    const xs = new Float32Array(count);
    const ys = new Float32Array(count);
    const f = this.dpr / 2;
    for (let j = 0; j < count; j++) {
      const i = rows[j];
      xs[j] = (this.k.ax * pos[2 * i + 1] + this.k.bx) * f;
      ys[j] = (this.k.ay * pos[2 * i] + this.k.by) * f;
    }
    return { xs, ys };
  }

  /**
   * One exposure for every model on this screen, from the real places: their most crowded pixels
   * show at EXPOSURE_LEVEL. A model that piles places into the middle shows brighter there.
   */
  private exposureValue(): number {
    const key = [this.w, this.h, this.dpr, this.state.lat];
    if (this.exposure && this.exposure.key.every((v, i) => v === key[i])) return this.exposure.value;
    const { lat, lon } = this.state;
    const n = lat.length;
    const pos = new Float32Array(2 * n);
    for (let i = 0; i < n; i++) {
      pos[2 * i] = lat[i];
      pos[2 * i + 1] = lon[i];
    }
    const hw = Math.ceil(this.canvas.width / 2);
    const hh = Math.ceil(this.canvas.height / 2);
    const all = Uint32Array.from({ length: n }, (_, i) => i);
    const { xs, ys } = this.halfPoints(pos, all, n);
    const field = new Float32Array(hw * hh);
    accumulate(field, hw, hh, xs, ys, gaussKernel((this.sizes().sigma * this.dpr) / 2));
    const value = exposureFor(quantile(field, 0.995), EXPOSURE_LEVEL);
    this.exposure = { key, value };
    return value;
  }

  private rest(pos: Float32Array): { halo: HTMLCanvasElement; core: HTMLCanvasElement } {
    const { tone, emphasis } = this.state;
    const key = [pos, this.w, this.h, this.dpr, tone, emphasis];
    if (this.restLayer && this.restLayer.key.every((v, i) => v === key[i])) return this.restLayer;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const base = tone === "ai" ? this.colours.ai : this.colours.spelling;
    const coreRgb = tone === "ai" ? this.colours.aiCore : this.colours.spellingCore;
    const { core: coreR, sigma } = this.sizes();
    const n = pos.length >> 1;
    const brightRows = new Uint32Array(n);
    const faintRows = new Uint32Array(n);
    let nb = 0;
    let nf = 0;
    for (let i = 0; i < n; i++) {
      if (!emphasis || emphasis[i]) brightRows[nb++] = i;
      else faintRows[nf++] = i;
    }
    // The halo: a field of light at half resolution, scaled up when drawn (it has no edges).
    const hw = Math.ceil(cw / 2);
    const hh = Math.ceil(ch / 2);
    const field = new Float32Array(hw * hh);
    const kernel = gaussKernel((sigma * this.dpr) / 2);
    // A few lit places (the cities) are drawn brighter and larger, so they read at this exposure.
    const boost = emphasis ? emphasisBoost(n, nb) : { halo: 1, core: 1 };
    const b = this.halfPoints(pos, brightRows, nb);
    accumulate(field, hw, hh, b.xs, b.ys, kernel, boost.halo, nb);
    if (nf) {
      const f = this.halfPoints(pos, faintRows, nf);
      accumulate(field, hw, hh, f.xs, f.ys, kernel, FAINT_WEIGHT, nf);
    }
    const halo = layerCanvas(hw, hh);
    const hc = halo.getContext("2d");
    if (hc) {
      const img = hc.createImageData(hw, hh);
      toneMap(field, this.exposureValue(), lightRamp(base, coreRgb), new Uint32Array(img.data.buffer));
      hc.putImageData(img, 0, 0);
    }
    // The cores: crisp discs, added over the halo, so each place stays a point inside its glow.
    const core = layerCanvas(cw, ch);
    const cc = core.getContext("2d");
    if (cc) {
      const img = cc.createImageData(cw, ch);
      const out = new Uint32Array(img.data.buffer);
      const cov = new Uint8Array(cw * ch);
      const pick = (rows: Uint32Array, count: number) => {
        const sub = new Float32Array(2 * count);
        for (let j = 0; j < count; j++) {
          sub[2 * j] = pos[2 * rows[j]];
          sub[2 * j + 1] = pos[2 * rows[j] + 1];
        }
        return sub;
      };
      if (nf) {
        stampDiscs(cov, pick(faintRows, nf), this.k, this.stampView(0), discMask(coreR * 0.8 * this.dpr));
        for (let p = 0; p < cov.length; p++) cov[p] = (cov[p] * 0.22) | 0;
      }
      const covB = new Uint8Array(cw * ch);
      stampDiscs(covB, pick(brightRows, nb), this.k, this.stampView(0), discMask(coreR * boost.core * this.dpr));
      for (let p = 0; p < cov.length; p++) if (covB[p] > cov[p]) cov[p] = covB[p];
      coverageToPixels(cov, out, base);
      cc.putImageData(img, 0, 0);
    }
    this.restLayer = { key, halo, core };
    return this.restLayer;
  }

  /** Keeps the frame just drawn in motion, to fade it out under the lights at rest. */
  private keepFrame(img: ImageData): void {
    const c = layerCanvas(img.width, img.height);
    c.getContext("2d")?.putImageData(img, 0, 0);
    this.fadeFrom = c;
  }

  private buffer(): { img: ImageData; out: Uint32Array } {
    if (!this.moving || this.moving.img.width !== this.canvas.width || this.moving.img.height !== this.canvas.height) {
      const img = this.ctx.createImageData(this.canvas.width, this.canvas.height);
      this.moving = { img, out: new Uint32Array(img.data.buffer) };
    }
    return this.moving;
  }

  private render(now: number): boolean {
    const { ctx } = this;
    const real = this.real();
    let busy = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tone = this.state.tone === "ai" ? this.colours.aiCore : this.colours.spellingCore;
    const side = squareSide(this.sizes().core, this.dpr);

    if (this.intro) {
      const t = (now - this.intro.start) / this.times.introMs;
      const { order, onset, sorted } = this.intro;
      const buf = this.buffer();
      buf.out.set(real.pixels);
      const lit = litCount(order, onset, t);
      const fresh = litCount(order, onset, t - FLASH);
      stampInto(buf.out, real.pixels, sorted.subarray(0, 2 * fresh), this.k, this.stampView(side), overTable(this.colours.real, tone, 0.85));
      stampInto(
        buf.out,
        real.pixels,
        sorted.subarray(2 * fresh, 2 * lit),
        this.k,
        this.stampView(side + Math.max(1, Math.round(this.dpr))),
        overTable(this.colours.real, this.colours.flash, 1),
      );
      ctx.putImageData(buf.img, 0, 0);
      if (t < 1) return true;
      this.intro = null;
      this.keepFrame(buf.img);
      this.glowIn = now;
      this.onIntroDone?.();
      // The model changed during the opening and its dots are not here: no lights to rest on.
      if (!this.state.positions) this.hide(now);
      return true;
    }

    if (this.travel) {
      const t = Math.min(1, (now - this.travel.start) / this.times.travelMs);
      const q = easeOut(t);
      const { from, to, cur } = this.travel;
      for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (to[i] - from[i]) * q;
      const buf = this.buffer();
      stampDots(buf.out, real.pixels, cur, this.k, this.stampView(side), overTable(this.colours.real, tone, 0.85));
      ctx.putImageData(buf.img, 0, 0);
      if (t < 1) {
        this.mark(now, cur);
        return true;
      }
      this.travel = null;
      this.keepFrame(buf.img);
      this.glowIn = now;
      busy = true;
    }

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(real.canvas, 0, 0);
    if (this.hidden !== null) {
      // No lights while the chosen dots are not here: the last frame fades out over the places.
      const t = Math.min(1, (now - this.hidden) / 320);
      if (this.fadeFrom && t < 1) {
        ctx.globalAlpha = 1 - t;
        ctx.drawImage(this.fadeFrom, 0, 0);
        ctx.globalAlpha = 1;
        return true;
      }
      this.fadeFrom = null;
      return false;
    }
    const pos = this.shown;
    if (pos) {
      const layers = this.rest(pos);
      let a = 1;
      if (this.glowIn !== null) {
        a = Math.min(1, (now - this.glowIn) / 420);
        if (a >= 1) {
          this.glowIn = null;
          this.fadeFrom = null;
        } else busy = true;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = a;
      ctx.drawImage(layers.halo, 0, 0, this.canvas.width, this.canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.65 * a;
      ctx.drawImage(layers.core, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      if (this.fadeFrom && a < 1) {
        ctx.globalAlpha = 1 - a;
        ctx.drawImage(this.fadeFrom, 0, 0);
      }
      ctx.globalAlpha = 1;
    }
    if (this.mark(now, pos)) busy = true;
    return busy;
  }

  /** The picked place (trail from its real position to each guess) and the hovered one. */
  private mark(now: number, pos: Float32Array | null): boolean {
    const { ctx, dpr } = this;
    const { lat, lon, selected, alt } = this.state;
    let busy = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const toneRgb = this.state.tone === "ai" ? this.colours.ai : this.colours.spelling;
    const toneCore = this.state.tone === "ai" ? this.colours.aiCore : this.colours.spellingCore;

    const h = this.hover;
    if (h !== null && h !== selected && pos) {
      const real = this.point(lat[h], lon[h]);
      const g = this.point(pos[2 * h], pos[2 * h + 1]);
      ctx.strokeStyle = rgba(this.colours.real, 0.7);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(real.x, real.y);
      ctx.lineTo(g.x, g.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(real.x, real.y, 3.5, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.shadowColor = rgba(toneRgb, 0.9);
      ctx.shadowBlur = 10;
      ctx.fillStyle = rgba(toneCore, 1);
      ctx.beginPath();
      ctx.arc(g.x, g.y, 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    if (selected === null || !pos) return busy;
    const since = this.select ? now - this.select.start : Infinity;
    const p = this.times.selectMs > 0 ? Math.min(1, since / this.times.selectMs) : 1;
    if (p < 1) busy = true;
    const q = easeOut(p);
    const real = this.point(lat[selected], lon[selected]);
    const trails: [Float32Array, [number, number, number], [number, number, number]][] = [];
    if (alt) trails.push([alt, this.colours.spelling, this.colours.spellingCore]);
    trails.push([pos, toneRgb, toneCore]);
    for (const [where, rgb, coreRgb] of trails) {
      const g = this.clamp(this.point(where[2 * selected], where[2 * selected + 1]));
      const x = real.x + (g.x - real.x) * q;
      const y = real.y + (g.y - real.y) * q;
      // A dark band under the trail, so it reads over the brightest part of the sky.
      ctx.strokeStyle = this.colours.night;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(real.x, real.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const grad = ctx.createLinearGradient(real.x, real.y, x, y);
      grad.addColorStop(0, rgba(this.colours.real, 0.55));
      grad.addColorStop(1, rgba(coreRgb, 1));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.shadowColor = rgba(rgb, 0.9);
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(real.x, real.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.fillStyle = rgba(coreRgb, 1);
      ctx.strokeStyle = this.colours.night;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 2 * Math.PI);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();
    }
    // The real position: a ring, with a pulse that spreads from it for a moment after the pick.
    if (this.times.selectMs > 0 && since < PULSE_MS) {
      const u = since / PULSE_MS;
      ctx.strokeStyle = rgba(this.colours.real, 0.6 * (1 - u));
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(real.x, real.y, 8 + 22 * easeOut(u), 0, 2 * Math.PI);
      ctx.stroke();
      busy = true;
    }
    ctx.strokeStyle = this.colours.night;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(real.x, real.y, 7, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = rgba(this.colours.real, 1);
    ctx.lineWidth = 2;
    ctx.stroke();
    return busy;
  }

  private clamp(p: { x: number; y: number }): { x: number; y: number } {
    const m = 10;
    return { x: Math.min(Math.max(p.x, m), this.w - m), y: Math.min(Math.max(p.y, m), this.h - m) };
  }
}

import { useEffect, useRef } from "react";
import type { PlacesJson } from "../lib/data";
import { type Layer, paintScene } from "../lib/footerView";
import { rgbOf, token } from "./Sky";

function imageOf(layer: Layer): ImageData {
  return new ImageData(new Uint8ClampedArray(layer.pixels.buffer), layer.width, layer.height);
}

/**
 * Draws the scene when it first comes near the window, and again once a change of its size has
 * settled, but only while it is near: one draw each time (the resize observer's first report, sent
 * as soon as it starts, finds the size already drawn). Returns a function that stops.
 */
export function watchScene(el: Element, draw: () => void, settleMs = 150): () => void {
  let near = false;
  let drawn = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    const size = `${el.clientWidth}x${el.clientHeight}`;
    if (!near || size === drawn) return;
    drawn = size;
    draw();
  };
  const io = new IntersectionObserver(
    ([entry]) => {
      near = entry.isIntersecting;
      update();
    },
    { rootMargin: "600px 0px" },
  );
  const ro = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(update, settleMs);
  });
  io.observe(el);
  ro.observe(el);
  return () => {
    io.disconnect();
    ro.disconnect();
    clearTimeout(timer);
  };
}

/**
 * The footer's closing scene: every place where it really is, as a light, with India tipped back
 * toward the north (lib/footerView.ts paints it). Drawn once the footer comes near the window, and
 * again when a resize settles; nothing moves.
 */
export function FooterSky({ places, total }: { places: PlacesJson | null; total: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !places || typeof IntersectionObserver === "undefined") return;
    const draw = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const ctx = c.getContext("2d");
      if (!w || !h || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { glow, lights } = paintScene(places.lat, places.lon, w, h, dpr, rgbOf(token("--sky-real")));
      c.width = lights.width;
      c.height = lights.height;
      // The lights go in as they are; the glow, scaled up, goes in behind them.
      ctx.putImageData(imageOf(lights), 0, 0);
      const g = document.createElement("canvas");
      g.width = glow.width;
      g.height = glow.height;
      g.getContext("2d")?.putImageData(imageOf(glow), 0, 0);
      ctx.globalCompositeOperation = "destination-over";
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(g, 0, 0, c.width, c.height);
      ctx.globalCompositeOperation = "source-over";
    };
    return watchScene(c, draw);
  }, [places]);

  return (
    <canvas
      ref={canvas}
      className="footer-scene"
      role="img"
      aria-label={`All ${total.toLocaleString("en-IN")} places where they really are, as points of light, with India tipped back toward the north.`}
    />
  );
}

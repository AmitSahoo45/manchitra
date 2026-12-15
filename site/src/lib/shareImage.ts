// The picture behind "Save image": one town, as a 1080 x 1350 PNG for a phone screen or a post.
// Dots only (rule R1); the town's miss in distance and direction (R2) beside spelling only (R3),
// with a key that says the gold dots are read from inside the model (lib/town.ts imageWords).
import type { PlacesJson } from "./data";
import { fitCoefficients } from "./fit";
import { placeLine, type ImageWords } from "./town";

export interface ImageColours {
  night: string;
  ink: string;
  soft: string;
  real: string;
  ai: string;
  spelling: string;
}

export interface ImageInput {
  places: PlacesJson;
  positions: Float32Array;
  row: number;
  words: ImageWords;
  colours: ImageColours;
  site: string;
  font: string;
}

const W = 1080;
const H = 1350;
const MAP_TOP = 560;
const MAP_BOTTOM = H - 170;

function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      out.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) out.push(line);
  return out;
}

export async function shareImage(i: ImageInput): Promise<Blob> {
  await Promise.all([
    document.fonts.load(`760 120px ${i.font}`),
    document.fonts.load(`450 40px ${i.font}`),
  ]).catch(() => undefined);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2D canvas");
  const c = i.colours;
  ctx.fillStyle = c.night;
  ctx.fillRect(0, 0, W, H);

  // The dots: every place's real position, faint, then where the model puts each one.
  const k = fitCoefficients({ x: 40, y: MAP_TOP, width: W - 80, height: MAP_BOTTOM - MAP_TOP, padding: 10 });
  const { places, positions, row } = i;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, MAP_TOP - 20, W, MAP_BOTTOM - MAP_TOP + 40);
  ctx.clip();
  ctx.fillStyle = c.real;
  ctx.globalAlpha = 0.28;
  for (let p = 0; p < places.lat.length; p++) {
    ctx.fillRect(k.ax * places.lon[p] + k.bx - 1, k.ay * places.lat[p] + k.by - 1, 2, 2);
  }
  ctx.fillStyle = c.ai;
  ctx.globalAlpha = 0.55;
  for (let p = 0; p < places.lat.length; p++) {
    ctx.fillRect(k.ax * positions[2 * p + 1] + k.bx - 1.2, k.ay * positions[2 * p] + k.by - 1.2, 2.4, 2.4);
  }
  ctx.globalAlpha = 1;
  const rx = k.ax * places.lon[row] + k.bx;
  const ry = k.ay * places.lat[row] + k.by;
  const gx = Math.min(Math.max(k.ax * positions[2 * row + 1] + k.bx, 20), W - 20);
  const gy = Math.min(Math.max(k.ay * positions[2 * row] + k.by, MAP_TOP), MAP_BOTTOM);
  ctx.strokeStyle = c.ai;
  ctx.lineWidth = 5;
  ctx.shadowColor = c.ai;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(rx, ry);
  ctx.lineTo(gx, gy);
  ctx.stroke();
  ctx.fillStyle = c.ai;
  ctx.beginPath();
  ctx.arc(gx, gy, 13, 0, 2 * Math.PI);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(rx, ry, 15, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();

  // The words.
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = c.soft;
  ctx.font = `500 34px ${i.font}`;
  ctx.fillText("India, as an AI remembers it", 72, 104);
  ctx.fillStyle = c.ink;
  ctx.font = `760 112px ${i.font}`;
  const name = places.name[row];
  let size = 112;
  while (ctx.measureText(name).width > W - 144 && size > 56) {
    size -= 8;
    ctx.font = `760 ${size}px ${i.font}`;
  }
  ctx.fillText(name, 72, 230);
  ctx.fillStyle = c.soft;
  ctx.font = `450 38px ${i.font}`;
  ctx.fillText(placeLine(places, row), 72, 290);
  ctx.font = `560 40px ${i.font}`;
  let y = 372;
  const say = (text: string, colour: string) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(86, y - 13, 11, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = c.ink;
    for (const l of lines(ctx, text, W - 190)) {
      ctx.fillText(l, 116, y);
      y += 52;
    }
    y += 10;
  };
  for (const line of i.words.says) say(line.text, line.tone === "ai" ? c.ai : c.spelling);

  // The key under the dots: whose lights these are, and the real places.
  ctx.font = `500 30px ${i.font}`;
  const keyY = H - 104;
  const first = 30 + ctx.measureText(i.words.key).width + 44;
  const real = first + 30 + ctx.measureText("Where the places really are").width > W - 144 ? "Real places" : "Where the places really are";
  ctx.fillStyle = c.ai;
  ctx.beginPath();
  ctx.arc(83, keyY - 10, 9, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = c.real;
  ctx.globalAlpha = 0.7;
  ctx.beginPath();
  ctx.arc(72 + first + 11, keyY - 10, 7, 0, 2 * Math.PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = c.soft;
  ctx.fillText(i.words.key, 102, keyY);
  ctx.fillText(real, 72 + first + 30, keyY);
  ctx.font = `450 30px ${i.font}`;
  ctx.fillText(i.site, 72, H - 44);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"),
  );
}

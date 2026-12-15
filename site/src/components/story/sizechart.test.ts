import { describe, expect, it } from "vitest";
import { labelBoxes, placeLabels, type LabelPoint } from "./SizeChart";

type B = { x: number; y: number; w: number; h: number };

/** Boxes that share more than `slack` pixels each way. */
function overlap(a: B, b: B, slack = 0): boolean {
  return a.x + slack < b.x + b.w && b.x + slack < a.x + a.w && a.y + slack < b.y + b.h && b.y + slack < a.y + a.h;
}

// The seven models' sizes and medians, placed as the chart places them (log2 size, km).
const raw: [string, number, number][] = [
  ["Qwen3-1.7B", 1.72, 544],
  ["sarvam-1", 2.53, 537],
  ["Llama-3.2-3B", 3.21, 477],
  ["Llama-3.1-8B", 8.03, 449],
  ["Qwen3-8B", 8.19, 502],
  ["sarvam-m", 23.57, 473],
  ["Mistral-Small-3.1-24B", 24, 429],
];
const x0 = Math.floor(Math.log2(1.72)) - 0.3;
const x1 = Math.ceil(Math.log2(24)) + 0.3;
const pts: LabelPoint[] = raw.map(([text, size, km]) => ({
  text,
  left: ((Math.log2(size) - x0) / (x1 - x0)) * 100,
  top: ((600 - km) / 200) * 100,
}));

describe("the size chart's labels", () => {
  it("keeps every label clear of the other labels and dots on a phone-sized plot", () => {
    const pos = placeLabels(pts, 290, 220);
    const boxes = labelBoxes(pts, pos, 290, 220);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i].label;
      expect(b.x >= -4 && b.x + b.w <= 294, `${pts[i].text} inside the plot`).toBe(true);
      for (let j = 0; j < boxes.length; j++) {
        if (i === j) continue;
        expect(overlap(boxes[i].label, boxes[j].label, 1), `${pts[i].text} / ${pts[j].text}`).toBe(false);
        expect(overlap(boxes[i].label, boxes[j].dot), `${pts[i].text} on the dot of ${pts[j].text}`).toBe(false);
      }
    }
  });

  it("puts a label to the right of its dot when there is room", () => {
    const lone: LabelPoint[] = [{ text: "A-1B", left: 20, top: 50 }];
    expect(placeLabels(lone, 290, 220)).toEqual(["right"]);
  });
});

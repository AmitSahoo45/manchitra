import { useEffect, useState } from "react";
import { stepAt, type Step } from "../lib/story";

/**
 * The story screen across the middle of the window. Each element with a data-step attribute is
 * watched against a line halfway down; on every change the screens are measured afresh and the
 * one across the line wins (lib/story.ts stepAt), so a crossing reported out of order, or a
 * missed one at an exact edge, cannot leave the wrong screen current. Starts at the opening.
 */
export function useActiveStep(ready: boolean): Step {
  const [step, setStep] = useState<Step>("opening");
  useEffect(() => {
    if (!ready || typeof IntersectionObserver === "undefined") return;
    const screens = Array.from(document.querySelectorAll<HTMLElement>("[data-step]"));
    const io = new IntersectionObserver(
      () => {
        const edges = screens.map((el) => {
          const box = el.getBoundingClientRect();
          return { step: (el.getAttribute("data-step") ?? "opening") as Step, top: box.top, bottom: box.bottom };
        });
        const now = stepAt(edges, window.innerHeight / 2);
        if (now) setStep(now);
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    screens.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ready]);
  return step;
}

import { useLayoutEffect, useState } from "react";
import { durationMs } from "../lib/motion";

function cssTime(name: string): number {
  if (typeof document === "undefined") return 0;
  return durationMs(getComputedStyle(document.documentElement).getPropertyValue(name));
}

/**
 * Runs from 0 to 1 over the CSS time `name`, again whenever `key` changes. Stays at 1 when that
 * time is 0 (reduced motion) and when rendered outside a browser, so the end state is the default.
 */
export function useTimeline(key: string, name: string): number {
  const [t, setT] = useState(1);
  useLayoutEffect(() => {
    const total = cssTime(name);
    if (!key || total === 0) {
      setT(1);
      return;
    }
    setT(0);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - start) / total);
      setT(k);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, name]);
  return t;
}

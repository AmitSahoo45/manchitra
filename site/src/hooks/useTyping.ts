import { useEffect, useRef, useState } from "react";
import { typingSteps } from "../lib/typing";

/**
 * The opening's prompt: types each name in turn and clears it, then types `last` and stops there.
 * When `last` changes later (a town picked), types the new name alone. With `animate` false
 * (reduced motion), shows `last` at once.
 */
export function useTyping(names: string[], last: string | null, animate: boolean): string {
  const [text, setText] = useState(animate ? "" : (last ?? ""));
  const typedOnce = useRef(false);
  const key = names.join("|");
  useEffect(() => {
    if (last === null) return;
    if (!animate) {
      setText(last);
      return;
    }
    const again = typedOnce.current;
    const steps = typingSteps(key.split("|").filter(Boolean), last, again);
    typedOnce.current = true;
    let i = 0;
    let timer = 0;
    const next = () => {
      setText(steps[i]);
      i++;
      if (i < steps.length) timer = window.setTimeout(next, 46);
    };
    next();
    return () => {
      window.clearTimeout(timer);
      // Undone before it began (React's development double run): the next run starts afresh.
      if (i <= 1 && !again) typedOnce.current = false;
    };
  }, [key, last, animate]);
  return text;
}

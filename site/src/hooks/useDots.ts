import { useEffect, useRef, useState } from "react";
import { loadDots, type PlacesJson } from "../lib/data";

/** Decoded positions per model key, fetched once each when first asked for. */
export function useDots(places: PlacesJson | null, keys: string[]) {
  const [dots, setDots] = useState<Record<string, Float32Array>>({});
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const requested = useRef(new Set<string>());
  const wanted = keys.join("|");

  useEffect(() => {
    if (!places) return;
    for (const key of wanted.split("|")) {
      if (!key || requested.current.has(key)) continue;
      requested.current.add(key);
      loadDots(key, places.id.length)
        .then((d) => setDots((prev) => ({ ...prev, [key]: d })))
        .catch(() => setMissing((prev) => new Set(prev).add(key)));
    }
  }, [places, wanted]);

  return { dots, missing };
}

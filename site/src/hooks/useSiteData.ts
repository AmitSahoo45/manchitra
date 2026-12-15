import { useEffect, useState } from "react";
import { loadJson, type ModelEntry, type PlacesJson, type StatesJson } from "../lib/data";

export interface SiteData {
  places: PlacesJson | null;
  models: ModelEntry[];
  states: StatesJson;
  failed: string | null;
}

/** The three JSON files the page needs before it can draw anything. */
export function useSiteData(): SiteData {
  const [data, setData] = useState<SiteData>({ places: null, models: [], states: {}, failed: null });
  useEffect(() => {
    Promise.all([
      loadJson<PlacesJson>("places.json"),
      loadJson<ModelEntry[]>("models.json"),
      loadJson<StatesJson>("states.json"),
    ])
      .then(([places, models, states]) => setData({ places, models, states, failed: null }))
      .catch((e: unknown) =>
        setData((d) => ({ ...d, failed: e instanceof Error ? e.message : String(e) })),
      );
  }, []);
  return data;
}

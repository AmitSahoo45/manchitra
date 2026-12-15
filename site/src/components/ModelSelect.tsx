import { useId } from "react";
import type { ModelEntry } from "../lib/data";
import { shortName } from "../lib/labels";

interface Props {
  models: ModelEntry[];
  value: string;
  onChange: (key: string) => void;
}

/** A compact model picker for the sections below the hero; it moves the hero's choice too. */
export function ModelSelect({ models, value, onChange }: Props) {
  const id = useId();
  return (
    <p className="model-select">
      <label htmlFor={id}>Model</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {models.map((m) => (
          <option key={m.key} value={m.key}>
            {shortName(m.label)}
          </option>
        ))}
      </select>
    </p>
  );
}

import { useId } from "react";
import { SPELLING, type ModelEntry } from "../lib/data";
import { shortName } from "../lib/labels";

interface Props {
  models: ModelEntry[];
  value: string;
  missing: ReadonlySet<string>;
  onChange: (key: string) => void;
}

/** Which model's lights the sky shows, or the spelling-only guess, with the shown model's licence note. */
export function ModelPicker({ models, value, missing, onChange }: Props) {
  const id = useId();
  const note = models.find((m) => m.key === value)?.note;
  return (
    <p className="picker">
      <label htmlFor={id}>Showing</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {models.map((m) => (
          <option key={m.key} value={m.key} disabled={missing.has(m.key)}>
            {shortName(m.label)}
            {missing.has(m.key) ? " (could not load)" : ""}
          </option>
        ))}
        <option value={SPELLING} disabled={missing.has(SPELLING)}>
          Spelling only (no model)
        </option>
      </select>
      {note && <span className="picker-note">{note}</span>}
    </p>
  );
}

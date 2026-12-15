import { SPELLING, type ModelEntry } from "../lib/data";
import { shortName } from "../lib/labels";
import { modelSub } from "./sections/rows";

interface Props {
  models: ModelEntry[];
  value: string;
  missing: ReadonlySet<string>;
  onChange: (key: string) => void;
}

/** Radio group of models, plus the spelling-only baseline, drawn as chips. */
export function ModelSwitcher({ models, value, missing, onChange }: Props) {
  const options = [
    ...models.map((m) => ({ key: m.key, label: shortName(m.label), note: modelSub(m) })),
    { key: SPELLING, label: "Spelling only", note: "No model, the letters of the name" },
  ];
  return (
    <fieldset className="switcher">
      <legend>Whose guesses to show</legend>
      <div className="chips">
        {options.map((o) => (
          <label
            key={o.key}
            className={o.key === SPELLING ? "chip chip-spelling" : "chip"}
            data-missing={missing.has(o.key) || undefined}
          >
            <input
              type="radio"
              name="model"
              value={o.key}
              checked={value === o.key}
              disabled={missing.has(o.key)}
              onChange={() => onChange(o.key)}
            />
            <span className="chip-name">{o.label}</span>
            <span className="chip-note">{missing.has(o.key) ? "Could not load" : o.note}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

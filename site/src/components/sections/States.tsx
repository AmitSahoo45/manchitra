import type { ModelEntry, StatesJson } from "../../lib/data";
import { shortName } from "../../lib/labels";
import { ModelSelect } from "../ModelSelect";
import { StateTable } from "../ScoreTable";

interface Props {
  models: ModelEntry[];
  states: StatesJson;
  selected: string;
  onSelect: (key: string) => void;
}

export function States({ models, states, selected, onSelect }: Props) {
  if (!models.length) return null;
  const current = models.find((m) => m.key === selected) ?? models[0];
  return (
    <section className="section" aria-labelledby="states-title">
      <h2 id="states-title">State by state</h2>
      <p className="section-lede">
        Sort by gain to find the blank spots: states where the model does no better than the
        letters of the name.
      </p>
      <ModelSelect models={models} value={current.key} onChange={onSelect} />
      <StateTable states={states} model={current.key} label={shortName(current.label)} />
    </section>
  );
}

interface Props {
  /** The model's short name; null for the spelling-only side alone. */
  label: string | null;
  ai: number | null;
  floor: number | null;
}

function Km({ v }: { v: number | null }) {
  return (
    <span className="duel-km">
      {v === null ? "–" : Math.round(v).toLocaleString("en-IN")}
      <span className="duel-unit"> km</span>
    </span>
  );
}

/** Two big numbers on the same places: a model's median distance and the spelling's (rule R3). */
export function Duel({ label, ai, floor }: Props) {
  return (
    <div className={label === null ? "duel single" : "duel"}>
      {label !== null && (
        <p className="duel-side duel-ai">
          <Km v={ai} />
          <span className="duel-who">
            <span className="key key-ai" aria-hidden="true" />
            <span>
              Read from inside <span className="nobr">{label}</span>
            </span>
          </span>
        </p>
      )}
      <p className="duel-side duel-spelling">
        <Km v={floor} />
        <span className="duel-who">
          <span className="key key-spelling" aria-hidden="true" />
          From the spelling alone
        </span>
      </p>
    </div>
  );
}

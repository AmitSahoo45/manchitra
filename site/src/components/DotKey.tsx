/** What the two kinds of dot mean, as a list of two; the AI is named first thing (five-second test). */
export function DotKey({ spelling, label }: { spelling: boolean; label: string }) {
  return (
    <ul className="dot-key">
      <li className="key-real">Where the place really is</li>
      <li className={spelling ? "key-guess key-spelling" : "key-guess"}>
        {spelling
          ? "Guessed from the spelling alone"
          : `Read from inside the AI${label ? ` (${label})` : ""}`}
      </li>
    </ul>
  );
}

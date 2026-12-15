import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { search, type PlaceHit, type PlaceIndex } from "../lib/search";

interface Props {
  index: PlaceIndex | null;
  total: number;
  onSelect: (row: number) => void;
}

/** Combobox: empty, typing, match list, no match, selected (design 11). */
export function LookupBox({ index, total, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const listId = `${id}-list`;
  const hits = useMemo(() => (index ? search(index, query) : []), [index, query]);
  const typed = query.trim() !== "";
  const showList = open && typed && hits.length > 0;

  function choose(hit: PlaceHit) {
    onSelect(hit.row);
    setQuery(hit.name);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && hits.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % hits.length);
    } else if (e.key === "ArrowUp" && hits.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter" && showList) {
      e.preventDefault();
      choose(hits[Math.min(active, hits.length - 1)]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="lookup">
      <label htmlFor={id} className="lookup-label">
        Type a town or village
      </label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        placeholder={index ? "For example, Bhubaneswar" : "Loading places…"}
        disabled={!index}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} role="listbox" className="matches" hidden={!showList}>
        {hits.map((hit, i) => (
          <li
            key={hit.row}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => {
              e.preventDefault();
              choose(hit);
            }}
          >
            <span className="match-name">{hit.name}</span>
            <span className="match-meta">
              {hit.state}, {hit.tier}
            </span>
          </li>
        ))}
      </ul>
      {open && typed && index && hits.length === 0 && (
        <p className="no-match" role="status">
          No place called “{query.trim()}” among the {total.toLocaleString("en-IN")} places here.
          Names that two or more places in India share are left out, so each name points to one
          place.
        </p>
      )}
    </div>
  );
}

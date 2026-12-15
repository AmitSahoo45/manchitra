// Place look-up: exact match first, then prefix, then substring, on normalised names.

export interface PlaceColumns {
  name: string[];
  state: string[];
  tier: string[];
}

export interface PlaceIndex {
  columns: PlaceColumns;
  keys: string[];
}

export interface PlaceHit {
  row: number;
  name: string;
  state: string;
  tier: string;
}

export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

export function buildIndex(columns: PlaceColumns): PlaceIndex {
  return { columns, keys: columns.name.map(normalizeName) };
}

export function search(index: PlaceIndex, q: string, limit = 8): PlaceHit[] {
  const query = normalizeName(q);
  if (query === "") return [];
  const exact: number[] = [];
  const prefix: number[] = [];
  const substring: number[] = [];
  index.keys.forEach((key, row) => {
    if (key === query) exact.push(row);
    else if (key.startsWith(query)) prefix.push(row);
    else if (key.includes(query)) substring.push(row);
  });
  const { name, state, tier } = index.columns;
  return [...exact, ...prefix, ...substring]
    .slice(0, limit)
    .map((row) => ({ row, name: name[row], state: state[row], tier: tier[row] }));
}

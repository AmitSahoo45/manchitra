/** A CSS time ("600ms", ".6s") in milliseconds; 0 when empty or unreadable. */
export function durationMs(value: string): number {
  const v = value.trim();
  const n = Number.parseFloat(v);
  if (!Number.isFinite(n)) return 0;
  return v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : 0;
}

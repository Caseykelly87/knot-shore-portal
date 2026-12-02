/**
 * Parse a numeric id taken from a route segment. Only a plain run of
 * digits is an id: parseInt would read "1abc" as 1 and "1e3" as 1, so a
 * mistyped URL would render another record's page instead of a 404.
 * Returns null for anything else, including values past the safe integer
 * range.
 */
export function parseRouteId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

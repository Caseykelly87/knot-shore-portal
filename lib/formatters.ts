/**
 * Display formatters for dashboard values.
 *
 * Currency uses USD by default with no fractional cents on the
 * dashboard's high-magnitude totals. Percentages are formatted
 * with one decimal place. Counts use locale-aware thousands
 * separators.
 */

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

const COUNT_WORDS = [
  "zero", "one", "two", "three", "four", "five",
  "six", "seven", "eight", "nine", "ten",
];

/** A small count as a word for prose ("three"), or digits above ten. */
export function countWord(value: number): string {
  return COUNT_WORDS[value] ?? String(value);
}

/** "a", "a and b", "a, b and c". */
export function listOf(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** The mark shown for a value the API reports as unknown (null). Never 0. */
export const BLANK_MARK = "n/a";

/** A percentage, or the blank mark for a value the API could not compute. */
export function formatPercentOrBlank(value: number | null): string {
  return value === null ? BLANK_MARK : formatPercent(value);
}

const MONTH_ABBREVIATIONS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// "2024-01-01", "2025-12-31" -> "Jan 2024 to Dec 2025". Used for labels
// that describe the data window, so they follow the data instead of a
// hardcoded range.
export function formatMonthRange(startIso: string | null, endIso: string | null): string {
  if (!startIso || !endIso) return "Full data window";
  const [sy, sm] = startIso.split("-").map(Number);
  const [ey, em] = endIso.split("-").map(Number);
  return `${MONTH_ABBREVIATIONS[sm - 1]} ${sy} to ${MONTH_ABBREVIATIONS[em - 1]} ${ey}`;
}

// "2025-12-31" -> "Dec 31, 2025". Parsed by hand so the server's time
// zone cannot move the date.
export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTH_ABBREVIATIONS[m - 1]} ${d}, ${y}`;
}

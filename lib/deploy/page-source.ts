/**
 * What a rendered page says it was built from. Every data page carries an
 * element with data-source and data-through: the freshness line
 * (components/DataFreshness.tsx) on most pages, the evaluation-window
 * note on /about/detection-quality. The platform's daily job reads pages
 * the same way (scripts/daily_job.py, FRESHNESS_ATTRS).
 *
 * data-source is "database" for a page built from the API's database,
 * "api-fixture" when the API served its bundled files, and
 * "portal-fixture" when the API could not be reached and the portal used
 * its own copy.
 */

/** An opening tag that carries data-source. */
const SOURCE_ELEMENT = /<[^>]*\sdata-source="[^"]*"[^>]*>/g;
const SOURCE_ATTR = /\sdata-source="([^"]*)"/;
const THROUGH_ATTR = /\sdata-through="([^"]*)"/;

export interface PageSource {
  /** The element's data-source. */
  source: string;
  /** Its data-through, an ISO date, or "" when the page has no data. */
  through: string;
}

/** Every element in the HTML that says what the page was built from, in order. */
export function readPageSources(html: string): PageSource[] {
  return Array.from(html.matchAll(SOURCE_ELEMENT), ([tag]) => ({
    source: tag.match(SOURCE_ATTR)?.[1] ?? "",
    through: tag.match(THROUGH_ATTR)?.[1] ?? "",
  }));
}

/**
 * A page as the checks see it: "database" when every element says the
 * database, "unmarked" when it has none, otherwise "fixture".
 */
export type PageVerdict = "database" | "fixture" | "unmarked";

export function pageVerdict(sources: PageSource[]): PageVerdict {
  if (sources.length === 0) return "unmarked";
  return sources.every((s) => s.source === "database") ? "database" : "fixture";
}

/** How a page reads in a log line: "database through 2026-12-17", or "portal-fixture through 2025-12-31". */
export function describeSources(sources: PageSource[]): string {
  const seen = new Set(sources.map((s) => `${s.source || "no source"} through ${s.through || "no date"}`));
  return seen.size === 0 ? "no element with data-source" : Array.from(seen).join(", ");
}

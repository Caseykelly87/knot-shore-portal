/**
 * The chain as the data describes it, for the about pages.
 *
 * The store count and the openings are read from the /summary/stores
 * snapshot (the knot-shore chain's frozen window), never written into
 * the copy: the live chain opens stores over time, and a literal count
 * goes stale on the next opening (tests/app/store-count-copy.test.ts).
 */

import snapshot from "@/fixtures/api-snapshots/summary/stores.json";

export interface ChainSummary {
  total: number;
  /** Stores trading on the window's first day. */
  atStart: number;
  /** Stores that opened inside the window, per calendar year. */
  openings: Array<{ year: number; count: number }>;
  start: string;
  end: string;
}

export function summarizeChain(
  stores: ReadonlyArray<{ open_date: string }>,
  window: { start: string; end: string },
): ChainSummary {
  const byYear = new Map<number, number>();
  let atStart = 0;
  for (const s of stores) {
    if (s.open_date <= window.start) {
      atStart += 1;
    } else {
      const year = Number(s.open_date.slice(0, 4));
      byYear.set(year, (byYear.get(year) ?? 0) + 1);
    }
  }
  const openings = Array.from(byYear, ([year, count]) => ({ year, count })).sort((a, b) => a.year - b.year);
  return { total: stores.length, atStart, openings, start: window.start, end: window.end };
}

/** "<n> stores open by <end>: <m> trading on <start>, then <a> opened in <year> and <b> in <year>." */
export function describeChain(s: ChainSummary): string {
  const head = `${s.total} ${s.total === 1 ? "store" : "stores"} open by ${s.end}: ${s.atStart} trading on ${s.start}`;
  if (s.openings.length === 0) return `${head}.`;
  const parts = s.openings.map((o, i) => (i === 0 ? `${o.count} opened in ${o.year}` : `${o.count} in ${o.year}`));
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `${head}, then ${list}.`;
}

/** The chain the offline copy holds. */
export const SNAPSHOT_CHAIN: ChainSummary = summarizeChain(snapshot.stores, snapshot.window);

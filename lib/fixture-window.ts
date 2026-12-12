/**
 * The date window of a row fixture.
 *
 * The row fixtures behind the offline /api/* routes are trimmed to the last
 * ROW_FIXTURE_WINDOW_DAYS days of the data, counted back from the newest
 * row, so none of them is large. The window is never written down as dates:
 * it is read from the rows (dateRange) and stated on each answer in the
 * X-Fixture-Window header, as "<first date>/<last date>".
 */

import { SNAPSHOT_DATA_START, SNAPSHOT_DATA_THROUGH } from "@/lib/api-snapshots";
import type { FixtureCoverage } from "@/lib/fallback-coverage";

export const FIXTURE_WINDOW_HEADER = "X-Fixture-Window";
export const ROW_FIXTURE_WINDOW_DAYS = 28;

const DAY_MS = 86_400_000;

type Dated = { date: string };

export function dateRange(rows: readonly Dated[]): { start: string; end: string } | null {
  if (rows.length === 0) return null;
  let start = rows[0].date;
  let end = rows[0].date;
  for (const r of rows) {
    if (r.date < start) start = r.date;
    if (r.date > end) end = r.date;
  }
  return { start, end };
}

function toUtcMs(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`);
}

/** The first day of a window of `days` calendar days that ends on `end`, both included. */
export function windowStart(end: string, days: number): string {
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError("days must be a positive whole number");
  }
  return new Date(toUtcMs(end) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
}

/** Rows dated within `days` calendar days ending on the newest row's date, in their order. */
export function trimToLastDays<T extends Dated>(rows: readonly T[], days: number): T[] {
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError("days must be a positive whole number");
  }
  const range = dateRange(rows);
  if (range === null) return [];
  const first = windowStart(range.end, days);
  return rows.filter((r) => r.date >= first);
}

/**
 * The dates a row fixture holds, for the online fallback: from its first
 * row, or from the start of the data when it is not trimmed, to its last.
 */
export function rowCoverage(rows: readonly Dated[]): FixtureCoverage {
  const range = dateRange(rows);
  if (range === null) return { start: null, end: SNAPSHOT_DATA_THROUGH, never: true };
  return { start: range.start <= SNAPSHOT_DATA_START ? null : range.start, end: range.end };
}

/** The X-Fixture-Window value for a fixture's rows, "none" when it has no rows. */
export function fixtureWindowValue(rows: readonly Dated[]): string {
  const range = dateRange(rows);
  return range === null ? "none" : `${range.start}/${range.end}`;
}

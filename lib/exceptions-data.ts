/**
 * Exceptions rows and the offline answer to an exceptions query.
 *
 * The API filters and pages the flags (lib/exceptions-query.ts holds the
 * view). Offline, and when the API fails, queryExceptionsSnapshot()
 * answers the same query from the API's own snapshot, in the same shape
 * and order as the API, so the page renders one kind of answer either
 * way.
 *
 * This module is pure (no server-only imports), so client components can
 * import the row type and flagRate. The server loader is in
 * lib/exceptions-data-server.ts.
 */

import { describeAnomaly } from "@/lib/anomaly-format";
import type { ExceptionsSummaryPayload, SummaryBody } from "@/lib/api-types";
import { EXCEPTIONS_PAGE_SIZE, type ExceptionsQuery } from "@/lib/exceptions-query";
import type { AnomalyFlagItem } from "@/lib/types";

export interface ExceptionRow {
  date: string;
  storeId: number;
  storeName: string;
  ruleId: string;
  severity: string;
  actualValue: number;
  expectedLow: number;
  expectedHigh: number;
  distanceFromBand: number;
  severityScore: number;
  description: string;
}

/** A /summary/exceptions answer without its envelope, or its snapshot. */
export type ExceptionsBody = SummaryBody<ExceptionsSummaryPayload>;
type ExceptionItem = ExceptionsBody["items"][number];

export function toExceptionRow(item: ExceptionItem): ExceptionRow {
  return {
    date: item.date,
    storeId: item.store_id,
    // A flag for a store missing from the dimension has no name.
    storeName: item.store_name ?? `Store ${item.store_id}`,
    ruleId: item.rule_id,
    severity: item.severity_level,
    actualValue: item.actual_value,
    expectedLow: item.expected_low,
    expectedHigh: item.expected_high,
    distanceFromBand: item.distance_from_band,
    severityScore: item.severity_score,
    description: describeAnomaly(item),
  };
}

/** The API's order: newest first, then store, then rule. */
function newestFirst(a: ExceptionItem, b: ExceptionItem): number {
  return b.date.localeCompare(a.date) || a.store_id - b.store_id || a.rule_id.localeCompare(b.rule_id);
}

/** Counts and filter values over a set of flags, as the API computes them for its window. */
function facetsOf(items: ExceptionItem[]): Pick<ExceptionsBody, "severity_counts" | "rule_ids" | "store_ids" | "window"> {
  const severity_counts = { info: 0, warning: 0, critical: 0 };
  for (const i of items) {
    if (i.severity_level === "info" || i.severity_level === "warning" || i.severity_level === "critical") {
      severity_counts[i.severity_level] += 1;
    }
  }
  const dates = items.map((i) => i.date).sort();
  return {
    severity_counts,
    rule_ids: Array.from(new Set(items.map((i) => i.rule_id))).sort(),
    store_ids: Array.from(new Set(items.map((i) => i.store_id))).sort((a, b) => a - b),
    window: dates.length ? { start: dates[0], end: dates[dates.length - 1] } : null,
  };
}

/**
 * Answers an exceptions query from a snapshot the way the API answers it.
 *
 * Severity, rule and store narrow the rows, the total and the page; the
 * severity counts, rule and store values, store-days and window still
 * describe the whole window, so the filter controls keep every option.
 * A date range is the window: the counts and values are taken over the
 * snapshot's flags in that range, and the store-days are null, because
 * the snapshot has no store rows to count over an arbitrary range.
 *
 * The snapshot is one API answer, so it holds at most the API's page cap
 * of the newest flags; withAllFlags() fills it from the complete flag
 * file first, and offlineCopyOf() says what the answer covers.
 */
export function queryExceptionsSnapshot(snapshot: ExceptionsBody, query: ExceptionsQuery): ExceptionsBody {
  const inRange = snapshot.items.filter(
    (i) => (!query.dateFrom || i.date >= query.dateFrom) && (!query.dateTo || i.date <= query.dateTo),
  );
  const matching = inRange
    .filter(
      (i) =>
        (!query.severity || i.severity_level === query.severity) &&
        (!query.ruleId || i.rule_id === query.ruleId) &&
        (query.storeId === undefined || i.store_id === query.storeId),
    )
    .sort(newestFirst);

  const offset = (query.page - 1) * EXCEPTIONS_PAGE_SIZE;
  const items = matching.slice(offset, offset + EXCEPTIONS_PAGE_SIZE);
  const ranged = query.dateFrom !== undefined || query.dateTo !== undefined;

  return {
    ...snapshot,
    ...(ranged ? { ...facetsOf(inRange), store_days: null } : {}),
    total: matching.length,
    returned: items.length,
    truncated: offset + items.length < matching.length,
    items,
  };
}

/**
 * The snapshot with every flag of its window in place of the newest
 * ones, taken from the API's /anomalies rows and named from `names`.
 * The snapshot's own counts already cover the whole window. Returns the
 * snapshot unchanged when the flag file does not hold exactly the
 * snapshot's total, so a flag file from another chain or window is
 * never mixed in.
 */
export function withAllFlags(
  snapshot: ExceptionsBody,
  flags: { total: number; items: readonly AnomalyFlagItem[] },
  names: ReadonlyMap<number, string>,
): ExceptionsBody {
  if (flags.items.length !== snapshot.total || flags.total !== snapshot.total) return snapshot;
  const items: ExceptionItem[] = flags.items
    .map((f) => ({ ...f, store_name: names.get(f.store_id) ?? null }))
    .sort(newestFirst);
  return { ...snapshot, items, returned: items.length, truncated: false };
}

/** What an offline answer can cover: the dates its flags span and how the URL's range sits against them. */
export interface OfflineCopy {
  /** First date the copy holds every flag from. */
  start: string;
  /** Last date of the copy's window. */
  end: string;
  /** Flags the copy holds, and flags in its window; equal when it holds all of them. */
  held: number;
  of: number;
  /**
   * "inside": the range is within start..end. "partly-outside": part of
   * the range is not in the copy, so its rows and counts cover only the
   * part that is. "outside": none of the range is in the copy, so nothing
   * is known about it here.
   */
  range: "inside" | "partly-outside" | "outside";
}

/**
 * Describes an offline answer. The view without a date range is the
 * copy's own window, dated by the page's freshness line. A range without
 * a start begins at the window's first day, and one without an end stops
 * at the copy's last day.
 */
export function offlineCopyOf(copy: ExceptionsBody, query: ExceptionsQuery): OfflineCopy | null {
  const windowStart = copy.window?.start;
  const end = copy.window?.end;
  if (!windowStart || !end) return null;
  const oldestHeld = copy.items.reduce((min, i) => (i.date < min ? i.date : min), end);
  const start = copy.items.length >= copy.total ? windowStart : oldestHeld;
  const held = copy.items.length;
  if (query.dateFrom === undefined && query.dateTo === undefined) {
    return { start, end, held, of: copy.total, range: "inside" };
  }
  const from = query.dateFrom ?? windowStart;
  const to = query.dateTo ?? end;
  const range = to < start || from > end ? "outside" : from < start || to > end ? "partly-outside" : "inside";
  return { start, end, held, of: copy.total, range };
}

export interface FlagRate {
  storeDays: number;
  /** Flags per 100 store-days. */
  per100: number;
}

/**
 * Puts a flag count in proportion: flags per 100 store-days. The
 * store-days are the API's count of store rows in the window, so a
 * store counts only from the day it opened; days times stores would
 * overstate them. Null when there is nothing to measure, including an
 * API that does not send the count.
 */
export function flagRate(totalFlags: number, storeDays: number | null | undefined): FlagRate | null {
  if (totalFlags <= 0 || !storeDays || storeDays <= 0) return null;
  return { storeDays, per100: (totalFlags / storeDays) * 100 };
}

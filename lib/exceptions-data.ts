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
 * of the newest flags; the caller says so on the page.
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

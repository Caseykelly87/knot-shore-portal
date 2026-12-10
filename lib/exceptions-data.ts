/**
 * Exceptions data shape transformer and client-side filter logic
 * for the /exceptions page.
 *
 * This module is pure (no server-only imports). The server-only
 * fetchExceptionsData lives in lib/exceptions-data-server.ts so that
 * client components can import shapeExceptionsData, applyFilters, and
 * the type definitions without pulling in server-only modules.
 *
 * Filtering happens client-side via applyFilters; the dataset is a few
 * hundred rows, small enough that re-filtering on every keystroke is
 * imperceptible.
 */

import { describeAnomaly } from "@/lib/anomaly-format";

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

export interface ExceptionsData {
  rows: ExceptionRow[];
  uniqueSeverities: string[];
  uniqueRules: string[];
  uniqueStores: number[];
  storeNamesById: Record<number, string>;
}

export interface ExceptionsFilters {
  dateFrom?: string;
  dateTo?: string;
  severities?: string[];
  storeId?: number;
  ruleId?: string;
}

export interface AnomalyFlagRaw {
  date: string;
  store_id: number;
  rule_id: string;
  actual_value: number;
  expected_low: number;
  expected_high: number;
  distance_from_band: number;
  severity_score: number;
  severity_level: string;
}

export interface AnomaliesEnvelope {
  total: number;
  limit: number;
  offset: number;
  items: AnomalyFlagRaw[];
}

export interface DimStoreRaw {
  store_id: number;
  store_name: string;
}

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

export function shapeExceptionsData(
  anomalies: AnomaliesEnvelope,
  dimStores: DimStoreRaw[],
): ExceptionsData {
  const storeNamesById: Record<number, string> = {};
  for (const s of dimStores) {
    storeNamesById[s.store_id] = s.store_name;
  }

  const rows: ExceptionRow[] = anomalies.items.map((item) => ({
    date: item.date,
    storeId: item.store_id,
    storeName: storeNamesById[item.store_id] ?? `Store ${item.store_id}`,
    ruleId: item.rule_id,
    severity: item.severity_level,
    actualValue: item.actual_value,
    expectedLow: item.expected_low,
    expectedHigh: item.expected_high,
    distanceFromBand: item.distance_from_band,
    severityScore: item.severity_score,
    description: describeAnomaly(item),
  }));

  rows.sort((a, b) => {
    const sevDiff = (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99);
    if (sevDiff !== 0) return sevDiff;
    return b.date.localeCompare(a.date);
  });

  return {
    rows,
    uniqueSeverities: Array.from(new Set(rows.map((r) => r.severity))).sort(),
    uniqueRules: Array.from(new Set(rows.map((r) => r.ruleId))).sort(),
    uniqueStores: Array.from(new Set(rows.map((r) => r.storeId))).sort((a, b) => a - b),
    storeNamesById,
  };
}

export function applyFilters(rows: ExceptionRow[], filters: ExceptionsFilters): ExceptionRow[] {
  return rows.filter((row) => {
    // ISO 8601 dates sort lexically the same way they sort chronologically,
    // so string comparison is the correct operator here — no Date parse needed.
    if (filters.dateFrom && row.date < filters.dateFrom) return false;
    if (filters.dateTo && row.date > filters.dateTo) return false;
    if (filters.severities && filters.severities.length > 0 && !filters.severities.includes(row.severity)) {
      return false;
    }
    if (filters.storeId !== undefined && row.storeId !== filters.storeId) return false;
    if (filters.ruleId && row.ruleId !== filters.ruleId) return false;
    return true;
  });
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

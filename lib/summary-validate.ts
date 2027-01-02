/**
 * Shape checks for the API responses the page loaders read. A check runs
 * before a response is cached, so a body that is not what the page
 * expects (a proxy's error page, a different API version) throws
 * UpstreamError, is never stored, and the page falls back to the
 * fixtures for that render only.
 */

import { freshnessFromApi } from "@/lib/data-source-state";
import { UpstreamError } from "@/lib/upstream";

type Body = Record<string, unknown>;

function asObject(body: unknown, what: string): Body {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new UpstreamError(`${what}: response is not an object`);
  }
  return body as Body;
}

function requireFields(body: Body, what: string, arrays: string[], objects: string[]): void {
  for (const key of arrays) {
    if (!Array.isArray(body[key])) throw new UpstreamError(`${what}: ${key} is not a list`);
  }
  for (const key of objects) {
    const v = body[key];
    if (!v || typeof v !== "object" || Array.isArray(v)) {
      throw new UpstreamError(`${what}: ${key} is not an object`);
    }
  }
}

function summary(what: string, arrays: string[], objects: string[]) {
  return (raw: unknown): void => {
    const body = asObject(raw, what);
    requireFields(body, what, arrays, objects);
    freshnessFromApi(body.freshness);
  };
}

export const validateDashboardSummary = summary(
  "/summary/dashboard",
  ["daily_trend", "top_stores", "trade_areas"],
  ["totals", "severity_counts"],
);

export const validateStoresSummary = summary("/summary/stores", ["stores"], []);

export const validateStoreSummary = summary(
  "/summary/stores/{id}",
  ["yoy_trend", "departments", "anomalies"],
  ["store", "totals"],
);

export const validateDepartmentsSummary = summary("/summary/departments", ["departments"], []);

export const validateDepartmentSummary = summary(
  "/summary/departments/{id}",
  ["by_store", "daily_trend"],
  ["totals"],
);

export const validateExceptionsSummary = (raw: unknown): void => {
  summary("/summary/exceptions", ["items", "rule_ids", "store_ids"], ["severity_counts"])(raw);
  if (typeof (raw as Body).total !== "number") {
    throw new UpstreamError("/summary/exceptions: total is not a number");
  }
};

export function validateFreshness(raw: unknown): void {
  freshnessFromApi(raw);
}

export function validateDimStores(raw: unknown): void {
  if (!Array.isArray(raw) || raw.some((s) => typeof (s as Body)?.store_id !== "number")) {
    throw new UpstreamError("/dim-stores: response is not a list of stores");
  }
}

export function validateDetectionQuality(raw: unknown): void {
  const body = asObject(raw, "/insights/detection-quality");
  requireFields(body, "/insights/detection-quality", [], [
    "contract", "scope", "scored_rules", "unscored_rules", "floors", "floor_checks",
  ]);
}

/** /health/pipeline: the lists the pipeline page reads, null where the API serves its files. */
export function validatePipelineHealth(raw: unknown): void {
  const what = "/health/pipeline";
  const body = asObject(raw, what);
  if (body.source !== "database" && body.source !== "fixture") {
    throw new UpstreamError(`${what}: source is not database or fixture`);
  }
  requireFields(body, what, ["runs"], []);
  // dbt_builds and dbt_problems may be missing (an API older than them) as well as null.
  for (const key of ["marts", "tables", "dbt_builds", "dbt_problems"]) {
    if (body[key] !== null && body[key] !== undefined && !Array.isArray(body[key])) {
      throw new UpstreamError(`${what}: ${key} is not a list or null`);
    }
  }
  if (typeof body.target_data_through !== "string") {
    throw new UpstreamError(`${what}: target_data_through is not a date`);
  }
}

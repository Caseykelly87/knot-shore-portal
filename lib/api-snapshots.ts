/**
 * Offline mode's data: the API's /summary/* responses for the frozen
 * 2024 to 2025 window, captured in fixtures/api-snapshots by
 * economic-data-api's scripts/export_summary_snapshots.py. A page built
 * offline, or as the fallback when the API fails, maps one of these
 * through the same function that maps a live answer, so both modes show
 * the API's own figures and the portal does no arithmetic of its own.
 *
 * Each file is the response without its freshness block and served_from;
 * the caller supplies the freshness. The responses are imported lazily,
 * so a page loads only the one it shows.
 */

import manifest from "@/fixtures/api-snapshots/manifest.json";
import { NotFoundError } from "@/lib/errors";
import type {
  DashboardSummaryPayload,
  DepartmentSummaryPayload,
  DepartmentsSummaryPayload,
  ExceptionsSummaryPayload,
  StoreSummaryPayload,
  StoresSummaryPayload,
  SummaryBody,
} from "@/lib/api-types";
import type { PaginatedAnomalies } from "@/lib/types";

/** First and last business date the snapshots cover. */
export const SNAPSHOT_DATA_START: string = manifest.data_window.start;
export const SNAPSHOT_DATA_THROUGH: string = manifest.data_window.end;

function body<T>(mod: { default: unknown }): SummaryBody<T> {
  return mod.default as SummaryBody<T>;
}

export async function loadDashboardSnapshot(): Promise<SummaryBody<DashboardSummaryPayload>> {
  return body(await import("@/fixtures/api-snapshots/summary/dashboard.json"));
}

export async function loadStoresSnapshot(): Promise<SummaryBody<StoresSummaryPayload>> {
  return body(await import("@/fixtures/api-snapshots/summary/stores.json"));
}

/** A store's drilldown response; NotFoundError when the snapshots have no such store. */
export async function loadStoreSnapshot(storeId: number): Promise<SummaryBody<StoreSummaryPayload>> {
  if (!manifest.store_ids.includes(storeId)) {
    throw new NotFoundError(`Store ${storeId} is not in the snapshots`);
  }
  return body(await import(`@/fixtures/api-snapshots/summary/stores/${storeId}.json`));
}

export async function loadDepartmentsSnapshot(): Promise<SummaryBody<DepartmentsSummaryPayload>> {
  return body(await import("@/fixtures/api-snapshots/summary/departments.json"));
}

/** A department's drilldown response; NotFoundError when the snapshots have no such department. */
export async function loadDepartmentSnapshot(
  departmentId: number,
): Promise<SummaryBody<DepartmentSummaryPayload>> {
  if (!manifest.department_ids.includes(departmentId)) {
    throw new NotFoundError(`Department ${departmentId} is not in the snapshots`);
  }
  return body(await import(`@/fixtures/api-snapshots/summary/departments/${departmentId}.json`));
}

export async function loadExceptionsSnapshot(): Promise<SummaryBody<ExceptionsSummaryPayload>> {
  return body(await import("@/fixtures/api-snapshots/summary/exceptions.json"));
}

/**
 * Every flag of the snapshots' window, as the API's /anomalies rows
 * (fixtures/anomalies.json). The exceptions snapshot is one API answer
 * and holds at most the API's page cap of the newest flags; this file
 * holds all of them, so the offline copy can answer any date range.
 */
export async function loadAllFlags(): Promise<PaginatedAnomalies> {
  return (await import("@/fixtures/anomalies.json")).default as PaginatedAnomalies;
}

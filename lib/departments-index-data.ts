/**
 * Server-side departments index data fetcher and mapper for the
 * /departments listing page.
 *
 * The API's /summary/departments computes the per-department figures
 * over the full window (exact duplicate rows dropped, margin weighted by
 * net sales). shapeDepartmentsSummary() maps them onto the view model,
 * online from the API and offline from its snapshot
 * (lib/api-snapshots.ts). The window fields report what the totals span.
 *
 * Department names come from the reference list in lib/dim-departments:
 * the API does not expose a /dim-departments endpoint. Online,
 * /dim-stores supplies the number of stores in the chain; offline, the
 * /summary/stores snapshot does.
 */

import { DEPARTMENT_NAMES, getDepartmentName } from "@/lib/dim-departments";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDepartmentsSummary, validateDimStores } from "@/lib/summary-validate";
import { summaryFreshness, type PageFreshness } from "@/lib/data-source-state";
import { loadDepartmentsSnapshot, loadStoresSnapshot } from "@/lib/api-snapshots";
import type { DepartmentsSummaryPayload, SummaryBody } from "@/lib/api-types";

export interface DepartmentsIndexEntry {
  departmentId: number;
  departmentName: string;
  totalSales: number;
  totalTransactions: number;
  totalUnitsSold: number;
  storeCoverage: number;
  avgGrossMarginPct: number | null;
}

export interface DepartmentsIndexView {
  entries: DepartmentsIndexEntry[];
  windowStart: string | null;
  windowEnd: string | null;
}

export interface DepartmentsIndexResult extends DepartmentsIndexView {
  /** Stores in the chain: /dim-stores online, the stores snapshot offline. */
  totalStores: number;
  freshness: PageFreshness;
}

/** Department ids to list: the reference list plus any id the data adds. */
function departmentIdsWith(extra: number[]): number[] {
  const ids = new Set<number>(Object.keys(DEPARTMENT_NAMES).map(Number));
  extra.forEach((id) => ids.add(id));
  return Array.from(ids).sort((a, b) => a - b);
}

/** Maps the API's /summary/departments response, or its snapshot, onto the view model. */
export function shapeDepartmentsSummary(
  summary: SummaryBody<DepartmentsSummaryPayload>,
): DepartmentsIndexView {
  const byId = new Map(summary.departments.map((d) => [d.department_id, d]));
  const entries = departmentIdsWith(summary.departments.map((d) => d.department_id)).map((id) => {
    const d = byId.get(id);
    return {
      departmentId: id,
      departmentName: getDepartmentName(id),
      // A department the API does not list sold nothing in the window: its
      // sums are zero, but it has no margin, and a null margin stays null.
      totalSales: d?.net_sales ?? 0,
      totalTransactions: d?.transactions ?? 0,
      totalUnitsSold: d?.units_sold ?? 0,
      storeCoverage: d?.store_count ?? 0,
      avgGrossMarginPct: d ? d.gross_margin_pct : null,
    };
  });
  return {
    entries,
    windowStart: summary.window?.start ?? null,
    windowEnd: summary.window?.end ?? null,
  };
}

export async function fetchDepartmentsIndexData(): Promise<DepartmentsIndexResult> {
  return loadPageData("departments", {
    online: async (budget) => {
      const [summary, dimStores] = await Promise.all([
        fetchUpstreamJson<DepartmentsSummaryPayload>("/summary/departments", budget, {
          validate: validateDepartmentsSummary,
        }),
        fetchUpstreamJson<unknown[]>("/dim-stores", budget, { validate: validateDimStores }),
      ]);
      return {
        ...shapeDepartmentsSummary(summary),
        totalStores: dimStores.length,
        freshness: summaryFreshness(summary),
      };
    },
    offline: async (freshness) => {
      const [summary, stores] = await Promise.all([loadDepartmentsSnapshot(), loadStoresSnapshot()]);
      return { ...shapeDepartmentsSummary(summary), totalStores: stores.stores.length, freshness };
    },
  });
}

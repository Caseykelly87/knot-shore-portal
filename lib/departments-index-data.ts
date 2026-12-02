/**
 * Server-side departments index data fetcher and shaper for the
 * /departments listing page.
 *
 * fetchDepartmentsIndexData() aggregates department-metrics across all
 * stores and dates into a per-department summary the index renders.
 * shapeDepartmentsIndexData() is the pure transform separated for
 * unit testing.
 *
 * Department names come from the hardcoded reference table in
 * lib/dim-departments — the upstream api does not expose a
 * /dim-departments endpoint and the taxonomy is small and stable.
 *
 * Totals are computed across the entire available window present in
 * the department-metrics source. The windowStart and windowEnd fields
 * on the result report that window so the index page can describe
 * what the totals span.
 *
 * Online, the API's /summary/departments returns the same aggregates
 * (duplicates dropped, margin weighted by net sales) in one response,
 * and /dim-stores supplies the number of stores in the chain.
 */

import type { DepartmentMetricsRaw } from "@/lib/store-metrics-loader";
import { dropExactDuplicateRows } from "@/lib/department-rows";
import { DEPARTMENT_NAMES, getDepartmentName } from "@/lib/dim-departments";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDepartmentsSummary, validateDimStores } from "@/lib/summary-validate";
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import type { DepartmentsSummaryPayload } from "@/lib/summary-types";

export interface DepartmentsIndexEntry {
  departmentId: number;
  departmentName: string;
  totalSales: number;
  totalTransactions: number;
  totalUnitsSold: number;
  storeCoverage: number;
  avgGrossMarginPct: number;
}

export interface DepartmentsIndexView {
  entries: DepartmentsIndexEntry[];
  windowStart: string | null;
  windowEnd: string | null;
}

export interface DepartmentsIndexResult extends DepartmentsIndexView {
  /** Stores in the chain, from dim_stores. */
  totalStores: number;
  freshness: PageFreshness;
}

/** Department ids to list: the reference list plus any id the data adds. */
function departmentIdsWith(extra: number[]): number[] {
  const ids = new Set<number>(Object.keys(DEPARTMENT_NAMES).map(Number));
  extra.forEach((id) => ids.add(id));
  return Array.from(ids).sort((a, b) => a - b);
}

export function shapeDepartmentsIndexData(
  deptMetrics: DepartmentMetricsRaw,
): DepartmentsIndexView {
  const salesById = new Map<number, number>();
  const txnsById = new Map<number, number>();
  const unitsById = new Map<number, number>();
  const storesById = new Map<number, Set<number>>();
  // Margin is sales-weighted: sum(net_sales * margin) / sum(net_sales),
  // the same definition the warehouse uses. An unweighted mean of daily
  // rates would let a small store-day count as much as a large one.
  const marginDollarsById = new Map<number, number>();
  const marginSalesById = new Map<number, number>();
  let minDate: string | null = null;
  let maxDate: string | null = null;

  // Exact duplicate rows are injected anomalies; summing them would
  // count that department twice on those store-days.
  for (const item of dropExactDuplicateRows(deptMetrics.items ?? [])) {
    salesById.set(item.department_id, (salesById.get(item.department_id) ?? 0) + item.net_sales);
    txnsById.set(
      item.department_id,
      (txnsById.get(item.department_id) ?? 0) + item.transactions,
    );
    unitsById.set(
      item.department_id,
      (unitsById.get(item.department_id) ?? 0) + item.units_sold,
    );
    let stores = storesById.get(item.department_id);
    if (!stores) {
      stores = new Set<number>();
      storesById.set(item.department_id, stores);
    }
    stores.add(item.store_id);
    if (typeof item.gross_margin_pct === "number") {
      marginDollarsById.set(
        item.department_id,
        (marginDollarsById.get(item.department_id) ?? 0) + item.net_sales * item.gross_margin_pct,
      );
      marginSalesById.set(
        item.department_id,
        (marginSalesById.get(item.department_id) ?? 0) + item.net_sales,
      );
    }
    if (minDate === null || item.date < minDate) minDate = item.date;
    if (maxDate === null || item.date > maxDate) maxDate = item.date;
  }

  const departmentIds = Object.keys(DEPARTMENT_NAMES)
    .map((id) => Number(id))
    .sort((a, b) => a - b);

  const entries: DepartmentsIndexEntry[] = departmentIds.map((id) => {
    const marginSales = marginSalesById.get(id) ?? 0;
    return {
      departmentId: id,
      departmentName: getDepartmentName(id),
      totalSales: salesById.get(id) ?? 0,
      totalTransactions: txnsById.get(id) ?? 0,
      totalUnitsSold: unitsById.get(id) ?? 0,
      storeCoverage: storesById.get(id)?.size ?? 0,
      avgGrossMarginPct:
        marginSales === 0 ? 0 : (marginDollarsById.get(id) ?? 0) / marginSales,
    };
  });

  return { entries, windowStart: minDate, windowEnd: maxDate };
}

/** Maps the API's /summary/departments response onto the view model. */
export function shapeDepartmentsSummary(summary: DepartmentsSummaryPayload): DepartmentsIndexView {
  const byId = new Map(summary.departments.map((d) => [d.department_id, d]));
  const entries = departmentIdsWith(summary.departments.map((d) => d.department_id)).map((id) => {
    const d = byId.get(id);
    return {
      departmentId: id,
      departmentName: getDepartmentName(id),
      totalSales: d?.net_sales ?? 0,
      totalTransactions: d?.transactions ?? 0,
      totalUnitsSold: d?.units_sold ?? 0,
      storeCoverage: d?.store_count ?? 0,
      avgGrossMarginPct: d?.gross_margin_pct ?? 0,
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
        freshness: freshnessFromApi(summary.freshness),
      };
    },
    offline: async (freshness) => {
      const [deptMetricsMod, dimStoresMod] = await Promise.all([
        import("@/fixtures/department-metrics.json"),
        import("@/fixtures/dim-stores.json"),
      ]);
      const view = shapeDepartmentsIndexData(
        deptMetricsMod.default as unknown as DepartmentMetricsRaw,
      );
      return { ...view, totalStores: (dimStoresMod.default as unknown[]).length, freshness };
    },
  });
}

/**
 * Server-side per-department data fetcher and mapper for
 * the drilldown page at /departments/[id].
 *
 * The API's /summary/departments/{id} computes the totals, the recent,
 * prior-period and year-ago periods (the same calendar slices for every
 * department), the per-store breakdown and the daily trend.
 * shapeDepartmentSummary() maps them onto the view model, online from
 * the API and offline from its snapshot (lib/api-snapshots.ts), and
 * works out the proportional changes between the periods. A period with
 * no data for the department gives a null change. Online, a 404 or 422
 * for the id is a 404 page; offline, so is an id without a snapshot.
 */

import { computeDelta } from "@/lib/dashboard-periods";
import { DEPARTMENT_NAMES, getDepartmentName } from "@/lib/dim-departments";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDepartmentSummary } from "@/lib/summary-validate";
import { summaryFreshness, type PageFreshness } from "@/lib/data-source-state";
import { loadDepartmentSnapshot } from "@/lib/api-snapshots";
import type { DepartmentPeriodPayload, DepartmentSummaryPayload, SummaryBody } from "@/lib/api-types";

export interface DepartmentByStoreBreakdown {
  storeId: number;
  storeName: string;
  tradeAreaProfile: string;
  totalSales: number;
  totalTransactions: number;
}

export interface DepartmentTrendPoint {
  date: string;
  totalSales: number;
}

/**
 * Proportional change of a KPI's recent-period value against an
 * earlier period. Either side is null when the comparison period has
 * no data for the department or carries a zero baseline.
 */
export interface DepartmentKpiDelta {
  pop: number | null;
  yoy: number | null;
}

export interface DepartmentKpiDeltas {
  totalSales: DepartmentKpiDelta;
  totalTransactions: DepartmentKpiDelta;
  avgDailySales: DepartmentKpiDelta;
  revenueShare: DepartmentKpiDelta;
}

export interface DepartmentView {
  departmentId: number;
  departmentName: string;
  totalSales: number;
  totalTransactions: number;
  totalUnitsSold: number;
  avgGrossMarginPct: number | null;
  storeCoverage: number;
  /** Stores in the chain, from dim_stores. */
  totalStores: number;
  avgDailySales: number;
  revenueShare: number;
  kpiDeltas: DepartmentKpiDeltas;
  windowStart: string | null;
  windowEnd: string | null;
  byStore: DepartmentByStoreBreakdown[];
  trend: DepartmentTrendPoint[];
}

export interface DepartmentData extends DepartmentView {
  freshness: PageFreshness;
}

export function isValidDepartmentId(id: number): boolean {
  return Object.prototype.hasOwnProperty.call(DEPARTMENT_NAMES, id);
}

interface DepartmentPeriodAggregate {
  totalSales: number;
  totalTransactions: number;
  avgDailySales: number;
  revenueShare: number;
}

/** Maps the API's /summary/departments/{id} response, or its snapshot, onto the view model. */
export function shapeDepartmentSummary(summary: SummaryBody<DepartmentSummaryPayload>): DepartmentView {
  const t = summary.totals;
  const periods = summary.periods;
  const metric = (p: DepartmentPeriodPayload | null, key: keyof DepartmentPeriodAggregate) => {
    if (p === null) return null;
    const values: DepartmentPeriodAggregate = {
      totalSales: p.net_sales,
      totalTransactions: p.transactions,
      avgDailySales: p.avg_daily_sales,
      revenueShare: p.revenue_share,
    };
    return values[key];
  };
  const deltaFor = (key: keyof DepartmentPeriodAggregate): DepartmentKpiDelta => {
    if (!periods) return { pop: null, yoy: null };
    const recent = metric(periods.recent, key);
    if (recent === null) return { pop: null, yoy: null };
    return {
      pop: computeDelta(recent, metric(periods.pop, key)),
      yoy: computeDelta(recent, metric(periods.yoy, key)),
    };
  };
  return {
    departmentId: summary.department_id,
    departmentName: getDepartmentName(summary.department_id),
    totalSales: t.net_sales,
    totalTransactions: t.transactions,
    totalUnitsSold: t.units_sold,
    // A department without sales has a null margin: unknown, not 0.
    avgGrossMarginPct: t.gross_margin_pct,
    storeCoverage: t.store_count,
    totalStores: t.total_stores,
    avgDailySales: t.avg_daily_sales,
    revenueShare: t.revenue_share,
    kpiDeltas: {
      totalSales: deltaFor("totalSales"),
      totalTransactions: deltaFor("totalTransactions"),
      avgDailySales: deltaFor("avgDailySales"),
      revenueShare: deltaFor("revenueShare"),
    },
    windowStart: summary.window?.start ?? null,
    windowEnd: summary.window?.end ?? null,
    byStore: summary.by_store.map((s) => ({
      storeId: s.store_id,
      storeName: s.store_name,
      tradeAreaProfile: s.trade_area_profile,
      totalSales: s.net_sales,
      totalTransactions: s.transactions,
    })),
    trend: summary.daily_trend.map((p) => ({ date: p.date, totalSales: p.net_sales })),
  };
}

export async function fetchDepartmentData(departmentId: number): Promise<DepartmentData> {
  return loadPageData("department", {
    online: async (budget) => {
      const summary = await fetchUpstreamJson<DepartmentSummaryPayload>(
        `/summary/departments/${departmentId}`,
        budget,
        { entity: true, validate: validateDepartmentSummary },
      );
      return { ...shapeDepartmentSummary(summary), freshness: summaryFreshness(summary) };
    },
    offline: async (freshness) => ({
      ...shapeDepartmentSummary(await loadDepartmentSnapshot(departmentId)),
      freshness,
    }),
  });
}

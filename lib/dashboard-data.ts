/**
 * Server-side dashboard data fetcher and mapper.
 *
 * fetchDashboardData() runs on the server (called from app/(dashboard)/page.tsx)
 * and returns a single shaped object the dashboard page renders.
 *
 * The API's /summary/dashboard computes every figure: KPI totals, the
 * daily trend, the top-stores ranking, the severity breakdown, the
 * trade-area comparison and the three comparison periods.
 * shapeDashboardSummary() maps that answer onto the view model, online
 * from the API and offline from its snapshot (lib/api-snapshots.ts). The
 * proportional deltas between periods are computed here.
 */

import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDashboardSummary } from "@/lib/summary-validate";
import { summaryFreshness, type PageFreshness } from "@/lib/data-source-state";
import { loadDashboardSnapshot } from "@/lib/api-snapshots";
import type { DashboardSummaryPayload, SummaryBody, SummaryPeriodKpis } from "@/lib/api-types";
import { computeDelta, type DashboardPeriods } from "@/lib/dashboard-periods";

export interface KPIDeltaInfo {
  /** The recent period's value; null when the API reports it as unknown. */
  recent: number | null;
  pop: number | null;
  yoy: number | null;
  popDelta: number | null;
  yoyDelta: number | null;
}

export interface KPIDeltas {
  totalSales: KPIDeltaInfo;
  totalTransactions: KPIDeltaInfo;
  activeExceptions: KPIDeltaInfo;
  avgLaborCostPct: KPIDeltaInfo;
}

export interface TradeAreaSummary {
  tradeArea: string;
  storeCount: number;
  totalSales: number;
  avgSalesPerStore: number;
  totalExceptions: number;
}

export interface DashboardView {
  totalSales: number;
  totalTransactions: number;
  activeExceptions: number;
  /** Null when the API could not compute it (no labor values); shown as a blank mark, never 0. */
  avgLaborCostPct: number | null;
  dailyTrend: Array<{ date: string; totalSales: number }>;
  topStores: Array<{ storeId: string; storeName: string; totalSales: number }>;
  exceptionSeverityCounts: { info: number; warning: number; critical: number };
  windowStartDate: string | null;
  windowEndDate: string | null;
  periods: DashboardPeriods | null;
  kpiDeltas: KPIDeltas;
  tradeAreaSummaries: TradeAreaSummary[];
}

export interface DashboardData extends DashboardView {
  freshness: PageFreshness;
}

function buildKpiDelta(
  recent: number | null,
  pop: number | null,
  yoy: number | null,
): KPIDeltaInfo {
  return {
    recent,
    pop,
    yoy,
    popDelta: recent === null ? null : computeDelta(recent, pop),
    yoyDelta: recent === null ? null : computeDelta(recent, yoy),
  };
}

const NO_DELTA: KPIDeltaInfo = { recent: null, pop: null, yoy: null, popDelta: null, yoyDelta: null };

/** Maps the API's /summary/dashboard response, or its snapshot, onto the view model. */
export function shapeDashboardSummary(summary: SummaryBody<DashboardSummaryPayload>): DashboardView {
  const periodsPayload = summary.periods;
  const periods: DashboardPeriods | null = periodsPayload
    ? {
        recent: { start: periodsPayload.recent.start, end: periodsPayload.recent.end },
        pop: periodsPayload.pop ? { start: periodsPayload.pop.start, end: periodsPayload.pop.end } : null,
        yoy: periodsPayload.yoy ? { start: periodsPayload.yoy.start, end: periodsPayload.yoy.end } : null,
      }
    : null;

  // A period with no labor values has a null average: unknown, so it has
  // no change against it and the card shows the blank mark.
  const labor = (p: SummaryPeriodKpis | null) => (p === null ? null : p.avg_labor_cost_pct);
  const kpiDeltas: KPIDeltas = periodsPayload
    ? {
        totalSales: buildKpiDelta(
          periodsPayload.recent.total_sales,
          periodsPayload.pop?.total_sales ?? null,
          periodsPayload.yoy?.total_sales ?? null,
        ),
        totalTransactions: buildKpiDelta(
          periodsPayload.recent.total_transactions,
          periodsPayload.pop?.total_transactions ?? null,
          periodsPayload.yoy?.total_transactions ?? null,
        ),
        activeExceptions: buildKpiDelta(
          periodsPayload.recent.exception_count,
          periodsPayload.pop?.exception_count ?? null,
          periodsPayload.yoy?.exception_count ?? null,
        ),
        avgLaborCostPct: buildKpiDelta(
          labor(periodsPayload.recent),
          labor(periodsPayload.pop),
          labor(periodsPayload.yoy),
        ),
      }
    : {
        totalSales: NO_DELTA,
        totalTransactions: NO_DELTA,
        activeExceptions: NO_DELTA,
        avgLaborCostPct: NO_DELTA,
      };

  return {
    totalSales: summary.totals.total_sales,
    totalTransactions: summary.totals.total_transactions,
    activeExceptions: summary.totals.exception_count,
    avgLaborCostPct: summary.totals.avg_labor_cost_pct,
    dailyTrend: summary.daily_trend.map((p) => ({ date: p.date, totalSales: p.total_sales })),
    topStores: summary.top_stores.map((s) => ({
      storeId: String(s.store_id),
      storeName: s.store_name,
      totalSales: s.total_sales,
    })),
    exceptionSeverityCounts: { ...summary.severity_counts },
    windowStartDate: summary.window?.start ?? null,
    windowEndDate: summary.window?.end ?? null,
    periods,
    kpiDeltas,
    tradeAreaSummaries: summary.trade_areas.map((t) => ({
      tradeArea: t.trade_area_profile,
      storeCount: t.store_count,
      totalSales: t.total_sales,
      avgSalesPerStore: t.avg_sales_per_store,
      totalExceptions: t.exception_count,
    })),
  };
}

export async function fetchDashboardData(): Promise<DashboardData> {
  return loadPageData("dashboard", {
    online: async (budget) => {
      const summary = await fetchUpstreamJson<DashboardSummaryPayload>("/summary/dashboard", budget, {
        validate: validateDashboardSummary,
      });
      return { ...shapeDashboardSummary(summary), freshness: summaryFreshness(summary) };
    },
    offline: async (freshness) => ({
      ...shapeDashboardSummary(await loadDashboardSnapshot()),
      freshness,
    }),
  });
}

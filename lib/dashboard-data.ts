/**
 * Server-side dashboard data fetcher and shaper.
 *
 * fetchDashboardData() runs on the server (called from app/(dashboard)/page.tsx)
 * and returns a single shaped object the dashboard page renders.
 *
 * Offline, shapeDashboardData() computes the view model from the bundled
 * store-metrics, anomalies and dim_stores fixtures: KPI aggregates, the
 * daily trend, the top-stores ranking and the severity breakdown over
 * the full window present in the fixtures. Online, the API's
 * /summary/dashboard returns the same aggregates in one response and
 * shapeDashboardSummary() maps them onto the same view model; the
 * proportional deltas are computed here in both modes.
 */

import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDashboardSummary } from "@/lib/summary-validate";
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import type { DashboardSummaryPayload, SummaryPeriodKpis } from "@/lib/summary-types";
import type { StoreMetricItem, StoreMetricsRaw } from "@/lib/store-metrics-loader";
import {
  computeDashboardPeriods,
  computeDelta,
  type DashboardPeriod,
  type DashboardPeriods,
} from "@/lib/dashboard-periods";

const TOP_STORES_COUNT = 5;
const TRADE_AREA_ORDER = ["suburban-family", "urban-dense", "value-market"] as const;

export interface KPIDeltaInfo {
  recent: number;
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
  avgLaborCostPct: number;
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

interface AnomalyItem {
  date?: string;
  store_id?: number;
  severity_level?: string;
}

interface AnomaliesRaw {
  total: number;
  limit?: number;
  offset?: number;
  items: AnomalyItem[];
}

interface DimStoreRaw {
  store_id: number;
  store_name: string;
  trade_area_profile?: string;
}

export function shapeDashboardData(
  anomalies: AnomaliesRaw,
  storeMetrics: StoreMetricsRaw,
  dimStores: DimStoreRaw[],
): DashboardView {
  const storeNames: Record<number, string> = {};
  for (const store of dimStores) {
    storeNames[store.store_id] = store.store_name;
  }

  const items = storeMetrics.items ?? [];

  let totalSales = 0;
  let totalTransactions = 0;
  let laborSum = 0;
  let laborCount = 0;
  const salesByDate = new Map<string, number>();
  const salesByStore = new Map<number, number>();
  let minDate: string | null = null;
  let maxDate: string | null = null;

  for (const item of items) {
    totalSales += item.total_sales;
    totalTransactions += item.transaction_count;
    if (typeof item.labor_cost_pct === "number") {
      laborSum += item.labor_cost_pct;
      laborCount += 1;
    }
    salesByDate.set(item.date, (salesByDate.get(item.date) ?? 0) + item.total_sales);
    salesByStore.set(item.store_id, (salesByStore.get(item.store_id) ?? 0) + item.total_sales);
    if (minDate === null || item.date < minDate) minDate = item.date;
    if (maxDate === null || item.date > maxDate) maxDate = item.date;
  }

  const avgLaborCostPct = laborCount === 0 ? 0 : laborSum / laborCount;

  const dailyTrend = Array.from(salesByDate.entries())
    .map(([date, total]) => ({
      date,
      totalSales: total,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const topStores = Array.from(salesByStore.entries())
    .map(([storeId, total]) => ({
      storeId: String(storeId),
      storeName: storeNames[storeId] ?? `Store ${storeId}`,
      totalSales: total,
    }))
    .sort((a, b) => b.totalSales - a.totalSales)
    .slice(0, TOP_STORES_COUNT);

  const exceptionSeverityCounts = { info: 0, warning: 0, critical: 0 };
  for (const item of anomalies.items ?? []) {
    if (item.severity_level === "info") exceptionSeverityCounts.info += 1;
    else if (item.severity_level === "warning") exceptionSeverityCounts.warning += 1;
    else if (item.severity_level === "critical") exceptionSeverityCounts.critical += 1;
  }

  const periods = computeDashboardPeriods(minDate, maxDate);
  const kpiDeltas = computeKpiDeltas(items, anomalies.items ?? [], periods);
  const tradeAreaSummaries = shapeTradeAreaComparison(items, anomalies.items ?? [], dimStores);

  return {
    totalSales,
    totalTransactions,
    activeExceptions: anomalies.total,
    avgLaborCostPct,
    dailyTrend,
    topStores,
    exceptionSeverityCounts,
    windowStartDate: minDate,
    windowEndDate: maxDate,
    periods,
    kpiDeltas,
    tradeAreaSummaries,
  };
}

export function shapeTradeAreaComparison(
  metricsItems: StoreMetricItem[],
  anomalyItems: AnomalyItem[],
  dimStores: DimStoreRaw[],
): TradeAreaSummary[] {
  const profileByStore = new Map<number, string>();
  const storesByProfile = new Map<string, Set<number>>();
  for (const store of dimStores) {
    const profile = store.trade_area_profile;
    if (!profile) continue;
    profileByStore.set(store.store_id, profile);
    let bucket = storesByProfile.get(profile);
    if (!bucket) {
      bucket = new Set<number>();
      storesByProfile.set(profile, bucket);
    }
    bucket.add(store.store_id);
  }

  const salesByProfile = new Map<string, number>();
  for (const item of metricsItems) {
    const profile = profileByStore.get(item.store_id);
    if (!profile) continue;
    salesByProfile.set(profile, (salesByProfile.get(profile) ?? 0) + item.total_sales);
  }

  const exceptionsByProfile = new Map<string, number>();
  for (const item of anomalyItems) {
    if (item.store_id === undefined) continue;
    const profile = profileByStore.get(item.store_id);
    if (!profile) continue;
    exceptionsByProfile.set(profile, (exceptionsByProfile.get(profile) ?? 0) + 1);
  }

  const profileOrder: string[] = [...TRADE_AREA_ORDER];
  storesByProfile.forEach((_value, profile) => {
    if (!profileOrder.includes(profile)) profileOrder.push(profile);
  });

  return profileOrder
    .filter((profile) => (storesByProfile.get(profile)?.size ?? 0) > 0)
    .map((profile) => {
      const storeCount = storesByProfile.get(profile)?.size ?? 0;
      const totalSales = salesByProfile.get(profile) ?? 0;
      return {
        tradeArea: profile,
        storeCount,
        totalSales,
        avgSalesPerStore: storeCount === 0 ? 0 : totalSales / storeCount,
        totalExceptions: exceptionsByProfile.get(profile) ?? 0,
      };
    });
}

interface PeriodAggregates {
  totalSales: number;
  totalTransactions: number;
  avgLaborCostPct: number;
  activeExceptions: number;
}

function aggregatePeriod(
  metricsItems: StoreMetricItem[],
  anomalyItems: AnomalyItem[],
  period: DashboardPeriod,
): PeriodAggregates {
  let totalSales = 0;
  let totalTransactions = 0;
  let laborSum = 0;
  let laborCount = 0;
  for (const item of metricsItems) {
    if (item.date < period.start || item.date > period.end) continue;
    totalSales += item.total_sales;
    totalTransactions += item.transaction_count;
    if (typeof item.labor_cost_pct === "number") {
      laborSum += item.labor_cost_pct;
      laborCount += 1;
    }
  }
  let activeExceptions = 0;
  for (const item of anomalyItems) {
    if (!item.date) continue;
    if (item.date < period.start || item.date > period.end) continue;
    activeExceptions += 1;
  }
  return {
    totalSales,
    totalTransactions,
    avgLaborCostPct: laborCount === 0 ? 0 : laborSum / laborCount,
    activeExceptions,
  };
}

function buildKpiDelta(
  recent: number,
  pop: number | null,
  yoy: number | null,
): KPIDeltaInfo {
  return {
    recent,
    pop,
    yoy,
    popDelta: computeDelta(recent, pop),
    yoyDelta: computeDelta(recent, yoy),
  };
}

function computeKpiDeltas(
  metricsItems: StoreMetricItem[],
  anomalyItems: AnomalyItem[],
  periods: DashboardPeriods | null,
): KPIDeltas {
  const empty: KPIDeltaInfo = {
    recent: 0,
    pop: null,
    yoy: null,
    popDelta: null,
    yoyDelta: null,
  };
  if (!periods) {
    return {
      totalSales: empty,
      totalTransactions: empty,
      activeExceptions: empty,
      avgLaborCostPct: empty,
    };
  }

  const recentAgg = aggregatePeriod(metricsItems, anomalyItems, periods.recent);
  const popAgg = periods.pop ? aggregatePeriod(metricsItems, anomalyItems, periods.pop) : null;
  const yoyAgg = periods.yoy ? aggregatePeriod(metricsItems, anomalyItems, periods.yoy) : null;

  return {
    totalSales: buildKpiDelta(
      recentAgg.totalSales,
      popAgg?.totalSales ?? null,
      yoyAgg?.totalSales ?? null,
    ),
    totalTransactions: buildKpiDelta(
      recentAgg.totalTransactions,
      popAgg?.totalTransactions ?? null,
      yoyAgg?.totalTransactions ?? null,
    ),
    activeExceptions: buildKpiDelta(
      recentAgg.activeExceptions,
      popAgg?.activeExceptions ?? null,
      yoyAgg?.activeExceptions ?? null,
    ),
    avgLaborCostPct: buildKpiDelta(
      recentAgg.avgLaborCostPct,
      popAgg?.avgLaborCostPct ?? null,
      yoyAgg?.avgLaborCostPct ?? null,
    ),
  };
}

/**
 * Maps the API's /summary/dashboard response onto the view model. The
 * API computes every aggregate with the rules shapeDashboardData uses,
 * so on the frozen window both give the same figures.
 */
export function shapeDashboardSummary(summary: DashboardSummaryPayload): DashboardView {
  const periodsPayload = summary.periods;
  const periods: DashboardPeriods | null = periodsPayload
    ? {
        recent: { start: periodsPayload.recent.start, end: periodsPayload.recent.end },
        pop: periodsPayload.pop ? { start: periodsPayload.pop.start, end: periodsPayload.pop.end } : null,
        yoy: periodsPayload.yoy ? { start: periodsPayload.yoy.start, end: periodsPayload.yoy.end } : null,
      }
    : null;

  // A period with no labor values averages to 0 offline; the API sends null.
  const labor = (p: SummaryPeriodKpis | null) =>
    p === null ? null : (p.avg_labor_cost_pct ?? 0);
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
          labor(periodsPayload.recent) ?? 0,
          labor(periodsPayload.pop),
          labor(periodsPayload.yoy),
        ),
      }
    : computeKpiDeltas([], [], null);

  return {
    totalSales: summary.totals.total_sales,
    totalTransactions: summary.totals.total_transactions,
    activeExceptions: summary.totals.exception_count,
    avgLaborCostPct: summary.totals.avg_labor_cost_pct ?? 0,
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
      return { ...shapeDashboardSummary(summary), freshness: freshnessFromApi(summary.freshness) };
    },
    offline: async (freshness) => {
      const [anomaliesMod, storeMetricsMod, dimStoresMod] = await Promise.all([
        import("@/fixtures/anomalies.json"),
        import("@/fixtures/store-metrics.json"),
        import("@/fixtures/dim-stores.json"),
      ]);
      const view = shapeDashboardData(
        anomaliesMod.default as unknown as AnomaliesRaw,
        storeMetricsMod.default as unknown as StoreMetricsRaw,
        dimStoresMod.default as unknown as DimStoreRaw[],
      );
      return { ...view, freshness };
    },
  });
}

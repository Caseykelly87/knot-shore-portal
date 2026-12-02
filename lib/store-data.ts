/**
 * Server-side per-store data fetcher and shape transformer for the
 * drilldown page at /stores/[id].
 *
 * Offline, shapeStoreData() composes the view model from the bundled
 * fixtures. Online, fetchStoreData(storeId) reads the store dimension
 * (one cached request shared by every store page) and the API's
 * /summary/stores/{id} in parallel; the page is a 404 unless the id is in
 * the dimension and has a summary. shapeStoreSummary() maps the summary
 * onto the same view model. An error answer is never cached, so unknown
 * ids cannot fill the cache.
 *
 * The yoy alignment is by month-day (e.g., 'Jul 1') rather than absolute
 * date, so the prior-year line in the chart sits directly under the
 * current-year line for that calendar position.
 *
 * Anomaly descriptions come from lib/anomaly-format, the same formatter
 * /exceptions uses, because the upstream api doesn't return a free-text
 * description field.
 */

import { getDepartmentName } from "@/lib/dim-departments";
import { describeAnomaly } from "@/lib/anomaly-format";
import { dropExactDuplicateRows } from "@/lib/department-rows";
import { NotFoundError } from "@/lib/errors";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDimStores, validateStoreSummary } from "@/lib/summary-validate";
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import type { StoreSummaryPayload } from "@/lib/summary-types";

// The drilldown shows the latest calendar year in the store's data and
// compares it with the year before. Both years are read from the data,
// so a regenerated canonical with a later window moves the page with it.

function yearBounds(year: number): { start: string; end: string } {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

/** Latest calendar year with a row for the store, or null if it has none. */
export function latestYearForStore(
  items: Array<{ date: string; store_id: number }>,
  storeId: number,
): number | null {
  let max: string | null = null;
  for (const i of items) {
    if (i.store_id === storeId && (max === null || i.date > max)) max = i.date;
  }
  return max === null ? null : Number(max.slice(0, 4));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Calendar 2025" for a whole year, else the months covered: "Jan to Mar 2026". */
export function periodLabelFor(year: number, first: string | null, last: string | null): string {
  if (first === null || last === null) return `Calendar ${year}`;
  if (first === `${year}-01-01` && last === `${year}-12-31`) return `Calendar ${year}`;
  const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
  return `${month(first)} to ${month(last)} ${year}`;
}

function periodLabelForDates(year: number, dates: string[]): string {
  if (dates.length === 0) return periodLabelFor(year, null, null);
  const sorted = [...dates].sort();
  return periodLabelFor(year, sorted[0], sorted[sorted.length - 1]);
}

export interface StoreView {
  storeId: number;
  storeName: string;
  address: string;
  city: string;
  zip: string;
  tradeAreaProfile: string;
  sqft: number;
  openDate: string;

  currentYear: number;
  priorYear: number;
  /** "Calendar 2025", or the months covered when the year is partial. */
  periodLabel: string;

  totalSales: number;
  totalTransactions: number;
  avgLaborCostPct: number;
  activeExceptions: number;

  yoyTrend: Array<{
    monthDay: string;
    currentYearSales: number;
    priorYearSales: number | null;
  }>;

  departmentMix: Array<{
    departmentId: number;
    departmentName: string;
    totalSales: number;
    revenueShare: number;
  }>;

  topDepartments: Array<{
    departmentId: number;
    departmentName: string;
    totalSales: number;
  }>;

  anomalies: Array<{
    date: string;
    severity: string;
    ruleId: string;
    description: string;
  }>;
}

export interface StoreData extends StoreView {
  freshness: PageFreshness;
}

export interface DimStoreRaw {
  store_id: number;
  store_name: string;
  address: string;
  city: string;
  zip: string;
  county_fips: string;
  trade_area_profile: string;
  sqft: number;
  open_date: string;
  base_daily_revenue: number;
}

export interface StoreMetricsRaw {
  total: number;
  items: Array<{
    date: string;
    store_id: number;
    total_sales: number;
    transaction_count: number;
    avg_basket_size?: number | null;
    labor_cost_pct?: number | null;
  }>;
}

export interface DeptMetricsRaw {
  total: number;
  items: Array<{
    date: string;
    store_id: number;
    department_id: number;
    net_sales: number;
    transactions: number;
    units_sold: number;
    gross_margin_pct: number;
  }>;
}

export interface AnomaliesRaw {
  total: number;
  items: Array<{
    date: string;
    store_id: number;
    rule_id: string;
    actual_value: number;
    expected_low: number;
    expected_high: number;
    distance_from_band: number;
    severity_score: number;
    severity_level: string;
  }>;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatMonthDay(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  const month = parts[1];
  const day = parts[2];
  return `${MONTH_NAMES[month - 1]} ${day}`;
}

function getMonthDayKey(dateStr: string): string {
  return dateStr.slice(5);
}

export function shapeStoreData(
  storeId: number,
  dimStores: DimStoreRaw[],
  currentYearMetrics: StoreMetricsRaw,
  priorYearMetrics: StoreMetricsRaw,
  deptMetrics: DeptMetricsRaw,
  anomalies: AnomaliesRaw,
): StoreView {
  const dimStore = dimStores.find((s) => s.store_id === storeId);
  if (!dimStore) {
    throw new NotFoundError(`Store ${storeId} not found in dim_stores`);
  }

  const currentYear =
    latestYearForStore(currentYearMetrics.items, storeId) ??
    latestYearForStore(priorYearMetrics.items, storeId) ??
    new Date().getUTCFullYear();
  const priorYear = currentYear - 1;
  const current = yearBounds(currentYear);
  const prior = yearBounds(priorYear);

  // The inputs may hold more than one year (offline mode passes the full
  // fixture), so the shaper applies the year window itself.
  const currentYearItems = currentYearMetrics.items.filter(
    (i) => i.store_id === storeId && i.date >= current.start && i.date <= current.end,
  );
  const totalSales = currentYearItems.reduce((sum, r) => sum + r.total_sales, 0);
  const totalTransactions = currentYearItems.reduce((sum, r) => sum + r.transaction_count, 0);
  const laborWithValues = currentYearItems.filter(
    (i): i is typeof i & { labor_cost_pct: number } => typeof i.labor_cost_pct === "number",
  );
  const avgLaborCostPct =
    laborWithValues.length === 0
      ? 0
      : laborWithValues.reduce((sum, r) => sum + r.labor_cost_pct, 0) / laborWithValues.length;
  const storeAnomalyItems = anomalies.items.filter((a) => a.store_id === storeId);
  const activeExceptions = storeAnomalyItems.length;

  const priorYearByMonthDay = new Map<string, number>();
  for (const item of priorYearMetrics.items.filter(
    (i) => i.store_id === storeId && i.date >= prior.start && i.date <= prior.end,
  )) {
    priorYearByMonthDay.set(getMonthDayKey(item.date), item.total_sales);
  }

  const yoyTrend = [...currentYearItems]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((item) => ({
      monthDay: formatMonthDay(item.date),
      currentYearSales: item.total_sales,
      priorYearSales: priorYearByMonthDay.get(getMonthDayKey(item.date)) ?? null,
    }));

  // Exact duplicate department rows are injected anomalies; drop them
  // so the department mix does not count a department twice.
  const deptItems = dropExactDuplicateRows(deptMetrics.items).filter(
    (i) => i.store_id === storeId && i.date >= current.start && i.date <= current.end,
  );
  const deptTotalsMap = new Map<number, number>();
  for (const item of deptItems) {
    deptTotalsMap.set(item.department_id, (deptTotalsMap.get(item.department_id) ?? 0) + item.net_sales);
  }
  const totalDeptSales = Array.from(deptTotalsMap.values()).reduce((sum, v) => sum + v, 0);
  const departmentMix = Array.from(deptTotalsMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([deptId, sales]) => ({
      departmentId: deptId,
      departmentName: getDepartmentName(deptId),
      totalSales: sales,
      revenueShare: totalDeptSales === 0 ? 0 : sales / totalDeptSales,
    }));

  const topDepartments = topFiveDepartments(departmentMix);

  const storeAnomalies = storeAnomalyItems.map((a) => ({
    date: a.date,
    severity: a.severity_level,
    ruleId: a.rule_id,
    description: describeAnomaly(a),
  }));

  return {
    storeId: dimStore.store_id,
    storeName: dimStore.store_name,
    address: dimStore.address,
    city: dimStore.city,
    zip: dimStore.zip,
    tradeAreaProfile: dimStore.trade_area_profile,
    sqft: dimStore.sqft,
    openDate: dimStore.open_date,
    currentYear,
    priorYear,
    periodLabel: periodLabelForDates(currentYear, currentYearItems.map((i) => i.date)),
    totalSales,
    totalTransactions,
    avgLaborCostPct,
    activeExceptions,
    yoyTrend,
    departmentMix,
    topDepartments,
    anomalies: storeAnomalies,
  };
}

function topFiveDepartments(departmentMix: StoreView["departmentMix"]): StoreView["topDepartments"] {
  return [...departmentMix]
    .sort((a, b) => b.totalSales - a.totalSales)
    .slice(0, 5)
    .map((d) => ({
      departmentId: d.departmentId,
      departmentName: d.departmentName,
      totalSales: d.totalSales,
    }));
}

/** Maps the API's /summary/stores/{id} response onto the view model. */
export function shapeStoreSummary(summary: StoreSummaryPayload): StoreView {
  const store = summary.store;
  const currentYear = summary.current_year ?? new Date().getUTCFullYear();
  const departmentMix = [...summary.departments]
    .sort((a, b) => a.department_id - b.department_id)
    .map((d) => ({
      departmentId: d.department_id,
      departmentName: getDepartmentName(d.department_id),
      totalSales: d.net_sales,
      revenueShare: d.revenue_share,
    }));
  return {
    storeId: store.store_id,
    storeName: store.store_name,
    address: store.address,
    city: store.city,
    zip: store.zip,
    tradeAreaProfile: store.trade_area_profile,
    sqft: store.sqft,
    openDate: store.open_date,
    currentYear,
    priorYear: summary.prior_year ?? currentYear - 1,
    periodLabel: periodLabelFor(
      currentYear,
      summary.current_year_window?.start ?? null,
      summary.current_year_window?.end ?? null,
    ),
    totalSales: summary.totals.total_sales,
    totalTransactions: summary.totals.total_transactions,
    avgLaborCostPct: summary.totals.avg_labor_cost_pct ?? 0,
    activeExceptions: summary.exception_count,
    yoyTrend: summary.yoy_trend.map((p) => ({
      monthDay: formatMonthDay(p.date),
      currentYearSales: p.total_sales,
      priorYearSales: p.prior_year_total_sales,
    })),
    departmentMix,
    topDepartments: topFiveDepartments(departmentMix),
    anomalies: summary.anomalies.map((a) => ({
      date: a.date,
      severity: a.severity_level,
      ruleId: a.rule_id,
      description: describeAnomaly(a),
    })),
  };
}

export async function fetchStoreData(storeId: number): Promise<StoreData> {
  return loadPageData("store", {
    online: async (budget) => {
      // Both at once, so a slow API costs one round trip, not two. The
      // id must be in the store dimension as well as have a summary.
      const [dimStores, summary] = await Promise.all([
        fetchUpstreamJson<Array<{ store_id: number }>>("/dim-stores", budget, {
          validate: validateDimStores,
        }),
        fetchUpstreamJson<StoreSummaryPayload>(`/summary/stores/${storeId}`, budget, {
          entity: true,
          validate: validateStoreSummary,
        }),
      ]);
      if (!dimStores.some((s) => s.store_id === storeId)) {
        throw new NotFoundError(`Store ${storeId} not found in dim_stores`);
      }
      return { ...shapeStoreSummary(summary), freshness: freshnessFromApi(summary.freshness) };
    },
    offline: async (freshness) => {
      const [dimStoresMod, storeMetricsMod, deptMetricsMod, anomaliesMod] = await Promise.all([
        import("@/fixtures/dim-stores.json"),
        import("@/fixtures/store-metrics.json"),
        import("@/fixtures/department-metrics.json"),
        import("@/fixtures/anomalies.json"),
      ]);
      // shapeStoreData filters items by store_id and by date window, so the
      // unfiltered full fixture is sufficient for both year slices.
      const allStoreMetrics = storeMetricsMod.default as unknown as StoreMetricsRaw;
      const view = shapeStoreData(
        storeId,
        dimStoresMod.default as unknown as DimStoreRaw[],
        allStoreMetrics,
        allStoreMetrics,
        deptMetricsMod.default as unknown as DeptMetricsRaw,
        anomaliesMod.default as unknown as AnomaliesRaw,
      );
      return { ...view, freshness };
    },
  });
}

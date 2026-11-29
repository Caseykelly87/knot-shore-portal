/**
 * Server-side per-store data fetcher and shape transformer for the
 * drilldown page at /stores/[id].
 *
 * fetchStoreData(storeId) issues five parallel fetches via the portal's
 * own /api/* route handlers (which route between fixtures and upstream
 * api based on api mode). shapeStoreData() is a pure transform separated
 * for unit testing — it composes the raw responses into a view model
 * the drilldown components render.
 *
 * The yoy alignment is by month-day (e.g., 'Jul 1') rather than absolute
 * date, so the prior-year line in the chart sits directly under the
 * current-year line for that calendar position.
 *
 * Anomaly descriptions come from lib/anomaly-format, the same formatter
 * /exceptions uses, because the upstream api doesn't return a free-text
 * description field.
 */

import { getApiMode } from "@/lib/api-mode";
import { getBaseUrl } from "@/lib/get-base-url";
import { getDepartmentName } from "@/lib/dim-departments";
import { fetchPaginated } from "@/lib/pagination";
import { describeAnomaly } from "@/lib/anomaly-format";
import { dropExactDuplicateRows } from "@/lib/department-rows";
import { fetchDimStores } from "@/lib/dim-stores-fetch";
import { NotFoundError } from "@/lib/errors";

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

function periodLabelFor(year: number, dates: string[]): string {
  if (dates.length === 0) return `Calendar ${year}`;
  const sorted = [...dates].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === `${year}-01-01` && last === `${year}-12-31`) return `Calendar ${year}`;
  const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
  return `${month(first)} to ${month(last)} ${year}`;
}

export interface StoreData {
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
): StoreData {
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

  const topDepartments = [...departmentMix]
    .sort((a, b) => b.totalSales - a.totalSales)
    .slice(0, 5)
    .map((d) => ({
      departmentId: d.departmentId,
      departmentName: d.departmentName,
      totalSales: d.totalSales,
    }));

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
    periodLabel: periodLabelFor(currentYear, currentYearItems.map((i) => i.date)),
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

interface RawStoreInputs {
  dimStores: DimStoreRaw[];
  currentYear: StoreMetricsRaw;
  priorYear: StoreMetricsRaw;
  deptMetrics: DeptMetricsRaw;
  anomalies: AnomaliesRaw;
}

async function loadRawStoreInputs(storeId: number): Promise<RawStoreInputs> {
  if (getApiMode() === "offline") {
    const [dimStoresMod, storeMetricsMod, deptMetricsMod, anomaliesMod] = await Promise.all([
      import("@/fixtures/dim-stores.json"),
      import("@/fixtures/store-metrics.json"),
      import("@/fixtures/department-metrics.json"),
      import("@/fixtures/anomalies.json"),
    ]);
    // shapeStoreData filters items by store_id and by date window, so the
    // unfiltered full fixture is sufficient for both year slices.
    const allStoreMetrics = storeMetricsMod.default as unknown as StoreMetricsRaw;
    return {
      dimStores: dimStoresMod.default as unknown as DimStoreRaw[],
      currentYear: allStoreMetrics,
      priorYear: allStoreMetrics,
      deptMetrics: deptMetricsMod.default as unknown as DeptMetricsRaw,
      anomalies: anomaliesMod.default as unknown as AnomaliesRaw,
    };
  }

  const base = getBaseUrl();

  // The store's full window first: the year the page shows comes from
  // its latest date, and the department rows are fetched for that year.
  const [dimStores, storeMetrics, anomalies] = await Promise.all([
    fetchDimStores<DimStoreRaw>(base),
    fetchPaginated<StoreMetricsRaw["items"][number]>(base, `/api/store-metrics?store_id=${storeId}`),
    fetchPaginated<AnomaliesRaw["items"][number]>(base, `/api/anomalies?store_id=${storeId}`),
  ]);
  const year = latestYearForStore(storeMetrics.items, storeId) ?? new Date().getUTCFullYear();
  const { start, end } = yearBounds(year);
  const deptMetrics = await fetchPaginated<DeptMetricsRaw["items"][number]>(
    base,
    `/api/department-metrics?store_id=${storeId}&start_date=${start}&end_date=${end}`,
  );

  return { dimStores, currentYear: storeMetrics, priorYear: storeMetrics, deptMetrics, anomalies };
}

export async function fetchStoreData(storeId: number): Promise<StoreData> {
  const { dimStores, currentYear, priorYear, deptMetrics, anomalies } =
    await loadRawStoreInputs(storeId);

  return shapeStoreData(storeId, dimStores, currentYear, priorYear, deptMetrics, anomalies);
}

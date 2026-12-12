/**
 * Server-side per-store data fetcher and mapper for the
 * drilldown page at /stores/[id].
 *
 * The API's /summary/stores/{id} computes the figures, and
 * shapeStoreSummary() maps them onto the view model. Online,
 * fetchStoreData(storeId) reads the store dimension (one cached request
 * shared by every store page) and the summary in parallel; the page is a
 * 404 unless the id is in the dimension and has a summary. An error
 * answer is never cached, so unknown ids cannot fill the cache. Offline,
 * the store's snapshot is mapped the same way; an id without a snapshot
 * is a 404. After an API failure an id without a snapshot is a
 * NoOfflineCopyError instead: the store may have opened after the build.
 *
 * The API aligns the prior year by month-day, so the prior-year line in
 * the chart sits directly under the current-year line for that calendar
 * position; the chart labels each point 'Jul 1' and so on.
 *
 * Anomaly descriptions come from lib/anomaly-format, the same formatter
 * /exceptions uses, because the upstream api doesn't return a free-text
 * description field.
 */

import { getDepartmentName } from "@/lib/dim-departments";
import { describeAnomaly } from "@/lib/anomaly-format";
import { NoOfflineCopyError, NotFoundError } from "@/lib/errors";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateDimStores, validateStoreSummary } from "@/lib/summary-validate";
import { summaryFreshness, type PageFreshness } from "@/lib/data-source-state";
import { loadStoreSnapshot } from "@/lib/api-snapshots";
import type { StoreSummaryPayload, SummaryBody } from "@/lib/api-types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Calendar 2025" for a whole year, else the months covered: "Jan to Mar 2026". */
export function periodLabelFor(year: number, first: string | null, last: string | null): string {
  if (first === null || last === null) return `Calendar ${year}`;
  if (first === `${year}-01-01` && last === `${year}-12-31`) return `Calendar ${year}`;
  const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
  return `${month(first)} to ${month(last)} ${year}`;
}

export interface StoreView {
  storeId: number;
  storeName: string;
  /** Street name only, never a house number. */
  street: string | null;
  /** Subdivision or neighbourhood. */
  subdivision: string | null;
  city: string | null;
  zip: string | null;
  region: string | null;
  tradeAreaProfile: string;
  sqft: number;
  openDate: string;

  currentYear: number;
  priorYear: number;
  /** "Calendar 2025", or the months covered when the year is partial. */
  periodLabel: string;

  totalSales: number;
  totalTransactions: number;
  /** Null when the API could not compute it; shown as a blank mark, never 0. */
  avgLaborCostPct: number | null;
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

function formatMonthDay(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  const month = parts[1];
  const day = parts[2];
  return `${MONTHS[month - 1]} ${day}`;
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

/** Maps the API's /summary/stores/{id} response, or its snapshot, onto the view model. */
export function shapeStoreSummary(summary: SummaryBody<StoreSummaryPayload>): StoreView {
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
    // An API on a database the ETL has not migrated yet sends the earlier
    // street line in address and null in street.
    street: store.street ?? store.address ?? null,
    subdivision: store.subdivision ?? null,
    city: store.city,
    zip: store.zip,
    region: store.region ?? null,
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
    avgLaborCostPct: summary.totals.avg_labor_cost_pct,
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
      return { ...shapeStoreSummary(summary), freshness: summaryFreshness(summary) };
    },
    offline: async (freshness) => {
      let snapshot: Awaited<ReturnType<typeof loadStoreSnapshot>>;
      try {
        snapshot = await loadStoreSnapshot(storeId);
      } catch (err) {
        if (err instanceof NotFoundError && freshness.portalReason === "upstream_failed") {
          throw new NoOfflineCopyError(`Store ${storeId} has no offline copy and the API failed`);
        }
        throw err;
      }
      return { ...shapeStoreSummary(snapshot), freshness };
    },
  });
}

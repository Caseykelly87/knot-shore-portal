/**
 * Hand-written responses in the shape of the API's summary endpoints,
 * small enough to check by eye. The window runs into 2026 so the tests
 * also cover data past the frozen 2024 to 2025 fixtures.
 */

import type {
  DashboardSummaryPayload,
  DepartmentSummaryPayload,
  DepartmentsSummaryPayload,
  ExceptionsSummaryPayload,
  StoreSummaryPayload,
  StoresSummaryPayload,
} from "@/lib/api-types";
import type { ApiFreshness } from "@/lib/data-source-state";
import { exceptionsApiPath } from "@/lib/exceptions-query";
import type { DimStore } from "@/lib/types";

export const API_BASE = "http://api.test";

export const databaseFreshness: ApiFreshness = {
  source: "database",
  reason: null,
  data_through: "2026-03-31",
  last_run: {
    run_id: 7,
    status: "succeeded",
    started_at: "2026-04-01T11:05:00+00:00",
    finished_at: "2026-04-01T11:06:00+00:00",
  },
  stale: false,
  as_of: "2026-04-01T15:00:00+00:00",
};

export const dimStores: DimStore[] = [
  {
    store_id: 1,
    store_name: "Knot Shore - Kirkwood",
    street: "Manchester Rd",
    subdivision: "Kirkwood",
    city: "Kirkwood",
    zip: "63122",
    county_fips: "29189",
    trade_area_profile: "suburban-family",
    sqft: 45000,
    open_date: "2010-01-01",
    base_daily_revenue: 100000,
    close_date: null,
    region: "St. Louis County West",
    address: "Manchester Rd",
    is_open: true,
  },
  {
    store_id: 2,
    store_name: "Knot Shore - Chesterfield",
    street: "Chesterfield Airport Rd",
    subdivision: "Chesterfield Valley",
    city: "Chesterfield",
    zip: "63017",
    county_fips: "29189",
    trade_area_profile: "urban-dense",
    sqft: 50000,
    open_date: "2012-01-01",
    base_daily_revenue: 120000,
    close_date: null,
    region: "St. Louis County West",
    address: "Chesterfield Airport Rd",
    is_open: true,
  },
];

export const dashboardSummary: DashboardSummaryPayload = {
  window: { start: "2024-01-01", end: "2026-03-31" },
  totals: { total_sales: 1000.5, total_transactions: 40, avg_labor_cost_pct: 0.12, exception_count: 3, store_days: 1642 },
  severity_counts: { info: 1, warning: 1, critical: 1 },
  daily_trend: [
    { date: "2026-03-30", total_sales: 400.25, transaction_count: 15 },
    { date: "2026-03-31", total_sales: 600.25, transaction_count: 25 },
  ],
  top_stores: [
    { store_id: 2, store_name: "Knot Shore - Chesterfield", total_sales: 600.25 },
    { store_id: 1, store_name: "Knot Shore - Kirkwood", total_sales: 400.25 },
  ],
  periods: {
    recent: { start: "2026-01-01", end: "2026-03-31", total_sales: 300, total_transactions: 30, avg_labor_cost_pct: 0.1, exception_count: 2, store_days: 180 },
    pop: { start: "2025-10-01", end: "2025-12-31", total_sales: 200, total_transactions: 20, avg_labor_cost_pct: 0.2, exception_count: 4, store_days: 184 },
    yoy: { start: "2025-01-01", end: "2025-03-31", total_sales: 250, total_transactions: 25, avg_labor_cost_pct: null, exception_count: 0, store_days: 90 },
  },
  trade_areas: [
    { trade_area_profile: "suburban-family", store_count: 1, total_sales: 400.25, avg_sales_per_store: 400.25, exception_count: 1 },
    { trade_area_profile: "urban-dense", store_count: 1, total_sales: 600.25, avg_sales_per_store: 600.25, exception_count: 2 },
  ],
  freshness: databaseFreshness,
};

export const storesSummary: StoresSummaryPayload = {
  window: { start: "2024-01-01", end: "2026-03-31" },
  stores: [
    { store_id: 1, store_name: "Knot Shore - Kirkwood", trade_area_profile: "suburban-family", street: "Manchester Rd", subdivision: "Kirkwood", city: "Kirkwood", zip: "63122", region: "St. Louis County West", open_date: "2010-01-01", close_date: null, is_open: true, total_sales: 400.25, total_transactions: 15, exception_count: 1, severity_counts: { info: 1, warning: 0, critical: 0 } },
    { store_id: 2, store_name: "Knot Shore - Chesterfield", trade_area_profile: "urban-dense", street: "Chesterfield Airport Rd", subdivision: "Chesterfield Valley", city: "Chesterfield", zip: "63017", region: "St. Louis County West", open_date: "2012-01-01", close_date: null, is_open: true, total_sales: 600.25, total_transactions: 25, exception_count: 2, severity_counts: { info: 0, warning: 1, critical: 1 } },
  ],
  freshness: databaseFreshness,
};

export const storeSummary: StoreSummaryPayload = {
  store: dimStores[1],
  current_year: 2026,
  prior_year: 2025,
  current_year_window: { start: "2026-01-01", end: "2026-03-31" },
  totals: { total_sales: 600.25, total_transactions: 25, avg_labor_cost_pct: 0.11 },
  exception_count: 2,
  yoy_trend: [
    { date: "2026-03-30", total_sales: 300, prior_year_total_sales: 280 },
    { date: "2026-03-31", total_sales: 300.25, prior_year_total_sales: null },
  ],
  departments: [
    { department_id: 1, net_sales: 100, revenue_share: 0.1 },
    { department_id: 2, net_sales: 300, revenue_share: 0.3 },
    { department_id: 3, net_sales: 50, revenue_share: 0.05 },
    { department_id: 4, net_sales: 250, revenue_share: 0.25 },
    { department_id: 5, net_sales: 200, revenue_share: 0.2 },
    { department_id: 6, net_sales: 100, revenue_share: 0.1 },
  ],
  deduplication: { exact_duplicate_rows_dropped: 0 },
  anomalies: [
    { date: "2026-03-30", store_id: 2, rule_id: "avg_ticket_band", actual_value: 30, expected_low: 36, expected_high: 42, distance_from_band: 6, severity_score: 0.5, severity_level: "warning" },
    { date: "2026-03-31", store_id: 2, rule_id: "labor_pct_band", actual_value: 0.2, expected_low: 0.1, expected_high: 0.15, distance_from_band: 0.05, severity_score: 0.9, severity_level: "critical" },
  ],
  freshness: databaseFreshness,
};

export const departmentsSummary: DepartmentsSummaryPayload = {
  window: { start: "2024-01-01", end: "2026-03-31" },
  departments: [
    { department_id: 1, net_sales: 700, transactions: 70, units_sold: 140, store_count: 2, gross_margin_pct: 0.42, revenue_share: 0.7 },
    { department_id: 3, net_sales: 300, transactions: 30, units_sold: 60, store_count: 1, gross_margin_pct: 0.25, revenue_share: 0.3 },
  ],
  deduplication: { exact_duplicate_rows_dropped: 1 },
  freshness: databaseFreshness,
};

export const departmentSummary: DepartmentSummaryPayload = {
  department_id: 3,
  window: { start: "2024-01-01", end: "2026-03-31" },
  data_window: { start: "2024-01-01", end: "2026-03-31" },
  totals: {
    net_sales: 300,
    transactions: 30,
    units_sold: 60,
    gross_margin_pct: 0.25,
    avg_daily_sales: 150,
    revenue_share: 0.3,
    store_count: 1,
    total_stores: 2,
  },
  periods: {
    recent: { start: "2026-01-01", end: "2026-03-31", net_sales: 120, transactions: 12, avg_daily_sales: 60, revenue_share: 0.3 },
    pop: { start: "2025-10-01", end: "2025-12-31", net_sales: 100, transactions: 10, avg_daily_sales: 50, revenue_share: 0.25 },
    yoy: null,
  },
  by_store: [
    { store_id: 2, store_name: "Knot Shore - Chesterfield", trade_area_profile: "urban-dense", net_sales: 300, transactions: 30 },
  ],
  daily_trend: [
    { date: "2026-03-30", net_sales: 140 },
    { date: "2026-03-31", net_sales: 160 },
  ],
  deduplication: { exact_duplicate_rows_dropped: 0 },
  freshness: databaseFreshness,
};

export const exceptionsSummary: ExceptionsSummaryPayload = {
  window: { start: "2026-03-30", end: "2026-03-31" },
  total: 1500,
  returned: 2,
  truncated: true,
  severity_counts: { info: 1000, warning: 400, critical: 100 },
  rule_ids: ["avg_ticket_band", "labor_pct_band"],
  store_ids: [1, 2],
  store_days: 4,
  items: [
    { date: "2026-03-31", store_id: 2, store_name: "Knot Shore - Chesterfield", rule_id: "labor_pct_band", actual_value: 0.2, expected_low: 0.1, expected_high: 0.15, distance_from_band: 0.05, severity_score: 0.9, severity_level: "critical" },
    { date: "2026-03-30", store_id: 1, store_name: "Knot Shore - Kirkwood", rule_id: "avg_ticket_band", actual_value: 30, expected_low: 36, expected_high: 42, distance_from_band: 6, severity_score: 0.5, severity_level: "warning" },
  ],
  freshness: databaseFreshness,
};

/** Routes of a stub API that answers with the samples above. */
export function sampleRoutes(): Record<string, unknown> {
  return {
    "/summary/dashboard": dashboardSummary,
    "/summary/stores": storesSummary,
    "/summary/stores/2": storeSummary,
    "/summary/departments": departmentsSummary,
    "/summary/departments/3": departmentSummary,
    // The exceptions page's default request: the first page of every flag.
    [exceptionsApiPath({ page: 1 })]: exceptionsSummary,
    "/dim-stores": dimStores,
    "/freshness": databaseFreshness,
  };
}

/**
 * A fetch stub for the sample API. Unknown paths answer 404 like the
 * API. Every call is recorded with its URL and init.
 */
export function stubApi(routes: Record<string, unknown> = sampleRoutes()) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchMock = async (input: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url: input, init });
    const url = new URL(input);
    if (url.origin !== API_BASE) {
      return new Response("wrong host", { status: 599 });
    }
    const key = url.pathname + url.search;
    if (key in routes) {
      return new Response(JSON.stringify(routes[key]), { status: 200 });
    }
    return new Response(JSON.stringify({ detail: "not found" }), { status: 404 });
  };
  return { fetchMock, calls };
}

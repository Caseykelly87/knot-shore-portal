/**
 * Response shapes of the economic-data-api summary endpoints the page
 * loaders read in online mode. Field names follow the API. Money is
 * rounded to 2 decimals and ratios to 6 by the API; margins are
 * weighted by net sales; department figures have exact duplicate rows
 * removed first.
 */

import type { ApiFreshness } from "@/lib/data-source-state";
import type { AnomalyFlagItem, DimStore } from "@/lib/types";

export interface DateWindow {
  start: string;
  end: string;
}

export interface SeverityCounts {
  info: number;
  warning: number;
  critical: number;
}

export interface SummaryPeriodKpis extends DateWindow {
  total_sales: number;
  total_transactions: number;
  avg_labor_cost_pct: number | null;
  exception_count: number;
}

export interface DashboardSummaryPayload {
  window: DateWindow | null;
  totals: {
    total_sales: number;
    total_transactions: number;
    avg_labor_cost_pct: number | null;
    exception_count: number;
  };
  severity_counts: SeverityCounts;
  daily_trend: Array<{ date: string; total_sales: number; transaction_count: number }>;
  top_stores: Array<{ store_id: number; store_name: string; total_sales: number }>;
  periods: {
    recent: SummaryPeriodKpis;
    pop: SummaryPeriodKpis | null;
    yoy: SummaryPeriodKpis | null;
  } | null;
  trade_areas: Array<{
    trade_area_profile: string;
    store_count: number;
    total_sales: number;
    avg_sales_per_store: number;
    exception_count: number;
  }>;
  freshness: ApiFreshness;
}

export interface StoresSummaryPayload {
  window: DateWindow | null;
  stores: Array<{
    store_id: number;
    store_name: string;
    trade_area_profile: string;
    total_sales: number;
    total_transactions: number;
    exception_count: number;
    severity_counts: SeverityCounts;
  }>;
  freshness: ApiFreshness;
}

export interface StoreSummaryPayload {
  store: DimStore;
  current_year: number | null;
  prior_year: number | null;
  current_year_window: DateWindow | null;
  totals: {
    total_sales: number;
    total_transactions: number;
    avg_labor_cost_pct: number | null;
  };
  exception_count: number;
  yoy_trend: Array<{ date: string; total_sales: number; prior_year_total_sales: number | null }>;
  departments: Array<{ department_id: number; net_sales: number; revenue_share: number }>;
  deduplication: { exact_duplicate_rows_dropped: number };
  anomalies: AnomalyFlagItem[];
  freshness: ApiFreshness;
}

export interface DepartmentsSummaryPayload {
  window: DateWindow | null;
  departments: Array<{
    department_id: number;
    net_sales: number;
    transactions: number;
    units_sold: number;
    store_count: number;
    /** Weighted by net sales; null when the department has no sales. */
    gross_margin_pct: number | null;
    revenue_share: number;
  }>;
  deduplication: { exact_duplicate_rows_dropped: number };
  freshness: ApiFreshness;
}

export interface DepartmentPeriodPayload extends DateWindow {
  net_sales: number;
  transactions: number;
  avg_daily_sales: number;
  revenue_share: number;
}

export interface DepartmentSummaryPayload {
  department_id: number;
  window: DateWindow;
  data_window: DateWindow;
  totals: {
    net_sales: number;
    transactions: number;
    units_sold: number;
    /** Weighted by net sales; null when the department has no sales. */
    gross_margin_pct: number | null;
    avg_daily_sales: number;
    revenue_share: number;
    store_count: number;
    total_stores: number;
  };
  periods: {
    recent: DepartmentPeriodPayload;
    pop: DepartmentPeriodPayload | null;
    yoy: DepartmentPeriodPayload | null;
  } | null;
  by_store: Array<{
    store_id: number;
    store_name: string;
    trade_area_profile: string;
    net_sales: number;
    transactions: number;
  }>;
  daily_trend: Array<{ date: string; net_sales: number }>;
  deduplication: { exact_duplicate_rows_dropped: number };
  freshness: ApiFreshness;
}

export interface ExceptionsSummaryPayload {
  window: DateWindow | null;
  total: number;
  returned: number;
  /** True when the API returned only the newest flags. An API without the field returns them all. */
  truncated?: boolean;
  severity_counts: SeverityCounts;
  rule_ids: string[];
  store_ids: number[];
  items: Array<AnomalyFlagItem & { store_name: string | null }>;
  freshness: ApiFreshness;
}

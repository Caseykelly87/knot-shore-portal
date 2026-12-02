/**
 * Row shapes of the store-metrics and department-metrics fixtures, as
 * the offline shapers read them. The shapers reason about the window
 * from the min and max dates of the rows they receive.
 */

export interface StoreMetricItem {
  date: string;
  store_id: number;
  total_sales: number;
  transaction_count: number;
  labor_cost_pct?: number | null;
}

export interface StoreMetricsRaw {
  total: number;
  limit?: number;
  offset?: number;
  items: StoreMetricItem[];
}

export interface DepartmentMetricItem {
  date: string;
  store_id: number;
  department_id: number;
  net_sales: number;
  transactions: number;
  units_sold: number;
  gross_margin_pct: number;
}

export interface DepartmentMetricsRaw {
  total: number;
  limit?: number;
  offset?: number;
  items: DepartmentMetricItem[];
}

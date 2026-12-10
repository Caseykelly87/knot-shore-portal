import { describe, it, expect } from "vitest";
import {
  loadStoreMetricsFixture,
  loadDepartmentMetricsFixture,
  loadAnomaliesFixture,
  loadDashboardSummaryFixture,
  loadHealthFixture,
} from "@/lib/fixture-loader";
import { DEPARTMENT_IDS, STORE_IDS } from "@/lib/generated/chain-ids";
import { ROW_FIXTURE_WINDOW_DAYS, dateRange } from "@/lib/fixture-window";
import manifest from "@/fixtures/api-snapshots/manifest.json";

/**
 * The bundled JSON fixtures, except health.json, are captured API
 * responses, the same JSON the API serves in online mode. These tests pin the
 * canonical values the API repo's own contract tests assert upstream,
 * so a fixture that drifts off the canonical dataset fails here rather
 * than silently feeding wrong numbers into every offline-mode shaper.
 */
describe("fixture loaders", () => {
  it("loadStoreMetricsFixture serves the last days of the canonical window", () => {
    const data = loadStoreMetricsFixture();
    const range = dateRange(data.items)!;
    // One row per store per day of the window. The stores are the chain's
    // (the generated id list), the days are ROW_FIXTURE_WINDOW_DAYS ending on
    // the snapshots' last date. Total and limit count the kept rows.
    expect(range.end).toBe(manifest.data_window.end);
    expect(data.items).toHaveLength(STORE_IDS.length * ROW_FIXTURE_WINDOW_DAYS);
    expect(data.total).toBe(data.items.length);
    expect(data.limit).toBe(data.items.length);
    expect(data.offset).toBe(0);
    expect(new Set(data.items.map((r) => r.store_id))).toEqual(new Set(STORE_IDS));
    const perDay = new Map<string, number>();
    for (const r of data.items) perDay.set(r.date, (perDay.get(r.date) ?? 0) + 1);
    expect(Array.from(perDay.values()).every((n) => n === STORE_IDS.length)).toBe(true);
    // The first store on the first day of the window: the anchor row, read
    // from the canonical store_daily_metrics parquet in the API repo.
    expect(data.items[0]).toMatchObject({
      date: range.start,
      store_id: STORE_IDS[0],
      total_sales: 110263.84,
      transaction_count: 2744,
      labor_cost_pct: 0.1097,
    });
  });

  it("loadDepartmentMetricsFixture serves the same days, stores and departments", () => {
    const data = loadDepartmentMetricsFixture();
    const stores = loadStoreMetricsFixture().items;
    // Counts follow the data: total and limit are the kept rows, the rows
    // cover the store fixture's window, and every id is one of the chain's.
    expect(data.total).toBe(data.items.length);
    expect(data.limit).toBe(data.items.length);
    expect(dateRange(data.items)).toEqual(dateRange(stores));
    expect(new Set(data.items.map((r) => r.date)).size).toBe(ROW_FIXTURE_WINDOW_DAYS);
    expect(data.items.every((r) => STORE_IDS.includes(r.store_id))).toBe(true);
    expect(data.items.every((r) => DEPARTMENT_IDS.includes(r.department_id))).toBe(true);
    // Rows sharing a date, store and department are exact copies: the
    // simulator injects duplicates on purpose, and the API serves and the
    // fixture keeps them whole.
    const byKey = new Map<string, string>();
    for (const r of data.items) {
      const key = `${r.date}|${r.store_id}|${r.department_id}`;
      const body = JSON.stringify(r);
      expect(byKey.get(key) ?? body).toBe(body);
      byKey.set(key, body);
    }
    expect(data.items.length).toBeGreaterThan(byKey.size);
    // The first department row of the window, read from the canonical
    // department_daily_metrics parquet in the API repo.
    expect(data.items[0]).toEqual({
      date: dateRange(stores)!.start,
      store_id: STORE_IDS[0],
      department_id: DEPARTMENT_IDS[0],
      net_sales: 10134.87,
      transactions: 250,
      units_sold: 780,
      gross_margin_pct: 0.4776,
    });
  });

  it("loadAnomaliesFixture serves the canonical anomaly-flags set", () => {
    const data = loadAnomaliesFixture();
    // 1,289 anomaly flags across all nine rules on the two-year window.
    expect(data.total).toBe(1289);
    expect(data.items).toHaveLength(1289);
    // The earliest flag: store 18's departments do not add up to its
    // store total on 2024-01-01, caught by department_reconciliation.
    expect(data.items[0]).toMatchObject({
      date: "2024-01-01",
      store_id: 18,
      rule_id: "department_reconciliation",
      severity_level: "warning",
    });
  });

  it("loadDashboardSummaryFixture serves the canonical recent-window aggregates", () => {
    const data = loadDashboardSummaryFixture();
    // The /dashboard-summary endpoint pre-aggregates the recent window
    // (calendar 2025). These totals are what the portal's own
    // recent-period KPI aggregation must reconcile against.
    expect(data.start_date).toBe("2025-01-01");
    expect(data.end_date).toBe("2025-12-31");
    expect(data.total_sales).toBe(698278530.44);
    expect(data.total_transactions).toBe(19837175);
    expect(data.average_labor_cost_pct).toBe(0.119428);
    expect(data.top_stores_by_revenue[0]).toEqual({
      store_id: 2,
      total_sales: 43165682.57,
    });
    expect(data.daily_sales_trend).toHaveLength(365);
  });

  it("loadDashboardSummaryFixture reports the canonical severity breakdown", () => {
    const data = loadDashboardSummaryFixture();
    const counts = Object.fromEntries(
      data.exception_count_by_severity.map((e) => [e.severity_level, e.count]),
    );
    // Calendar 2025 carries 664 of the 1,289 flags.
    expect(counts).toEqual({ info: 171, warning: 412, critical: 81 });
  });

  it("loadHealthFixture reports the portal's own offline health", () => {
    // Business-correctness: in offline mode the portal depends only on
    // its bundled fixtures, so the envelope has the API's /health shape
    // with every grocery file read from a fixture and readable, and the
    // macro pipeline not configured (the portal never reads it).
    const data = loadHealthFixture();
    expect(data.status).toBe("healthy");
    expect(data.grocery_pipeline.status).toBe("healthy");
    expect(data.grocery_pipeline.mode).toBe("fixture");
    expect(Object.values(data.grocery_pipeline.datasets).every((d) => d.readable)).toBe(true);
    expect(data.grocery_pipeline.data_through).toBe("2025-12-31");
    expect(data.macro_pipeline.status).toBe("not_configured");
  });
});

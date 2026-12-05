import { describe, it, expect } from "vitest";
import {
  loadStoreMetricsFixture,
  loadDepartmentMetricsFixture,
  loadAnomaliesFixture,
  loadDashboardSummaryFixture,
  loadHealthFixture,
} from "@/lib/fixture-loader";

/**
 * The bundled JSON fixtures, except health.json, are captured API
 * responses, the same JSON the API serves in online mode. These tests pin the
 * canonical values the API repo's own contract tests assert upstream,
 * so a fixture that drifts off the canonical dataset fails here rather
 * than silently feeding wrong numbers into every offline-mode shaper.
 */
describe("fixture loaders", () => {
  it("loadStoreMetricsFixture serves the last 90 days of the canonical window", () => {
    const data = loadStoreMetricsFixture();
    // 8 stores x the last 90 days (2025-10-03 to 2025-12-31) = 720
    // store-day rows. Total and limit count the kept rows.
    expect(data.items).toHaveLength(720);
    expect(data.total).toBe(720);
    expect(data.limit).toBe(720);
    expect(data.offset).toBe(0);
    expect(new Set(data.items.map((r) => r.store_id)).size).toBe(8);
    // Store 1 on the first day of the window: the anchor row, read from
    // the canonical store_daily_metrics parquet in the API repo.
    expect(data.items[0]).toMatchObject({
      date: "2025-10-03",
      store_id: 1,
      total_sales: 115580.3,
      transaction_count: 2773,
      labor_cost_pct: 0.1158,
    });
  });

  it("loadDepartmentMetricsFixture serves the same 90 days of department rows", () => {
    const data = loadDepartmentMetricsFixture();
    // The canonical department rows dated 2025-10-03 or later: 7,193,
    // including the 4 exact duplicates the simulator injects on purpose,
    // which the API serves and the fixture keeps.
    expect(data.items).toHaveLength(7193);
    expect(data.total).toBe(7193);
    expect(data.limit).toBe(7193);
    expect(data.items[0]).toEqual({
      date: "2025-10-03",
      store_id: 1,
      department_id: 1,
      net_sales: 12862.11,
      transactions: 306,
      units_sold: 995,
      gross_margin_pct: 0.476,
    });
    // Both trimmed fixtures end on the same day and start on the same day.
    const stores = loadStoreMetricsFixture().items.map((r) => r.date);
    const departments = data.items.map((r) => r.date);
    expect([departments[0], departments[departments.length - 1]]).toEqual([
      stores[0],
      stores[stores.length - 1],
    ]);
  });

  it("loadAnomaliesFixture serves the canonical anomaly-flags set", () => {
    const data = loadAnomaliesFixture();
    // 476 anomaly flags across all nine rules on the two-year window.
    expect(data.total).toBe(476);
    expect(data.items).toHaveLength(476);
    // The earliest flag: store 7 is missing a department on 2024-01-03,
    // caught by the department_coverage rule.
    expect(data.items[0]).toMatchObject({
      date: "2024-01-03",
      store_id: 7,
      rule_id: "department_coverage",
      actual_value: 9,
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
    expect(data.total_sales).toBe(231189103.51);
    expect(data.total_transactions).toBe(6747417);
    expect(data.average_labor_cost_pct).toBe(0.120525);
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
    // Calendar 2025 carries 255 of the 476 flags. The criticals are
    // gross-margin and labor-cost flags far past their bands.
    expect(counts).toEqual({ info: 79, warning: 138, critical: 38 });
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

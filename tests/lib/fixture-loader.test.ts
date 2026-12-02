import { describe, it, expect } from "vitest";
import {
  loadStoreMetricsFixture,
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
  it("loadStoreMetricsFixture serves the canonical store-metrics window", () => {
    const data = loadStoreMetricsFixture();
    // 8 stores across 731 days (the two full calendar years) —
    // 5848 store-day rows, the count the API contract tests pin.
    expect(data.total).toBe(5848);
    expect(data.items).toHaveLength(5848);
    // Store 1 on 2024-01-01 opens the window: the anchor row pinned
    // against the canonical parquet in the API repo.
    expect(data.items[0]).toMatchObject({
      date: "2024-01-01",
      store_id: 1,
      total_sales: 79067.6,
      transaction_count: 2089,
    });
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

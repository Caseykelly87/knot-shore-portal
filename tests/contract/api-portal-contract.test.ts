import { describe, it, expect } from "vitest";
import {
  loadStoreMetricsFixture,
  loadAnomaliesFixture,
  loadDashboardSummaryFixture,
  loadDimStoresFixture,
  loadDepartmentMetricsFixture,
  loadDetectionQualityFixture,
} from "@/lib/fixture-loader";
import { shapeDashboardData } from "@/lib/dashboard-data";
import { shapeStoresIndexData } from "@/lib/stores-index-data";
import { shapeDepartmentsIndexData } from "@/lib/departments-index-data";
import { shapeExceptionsData, applyFilters } from "@/lib/exceptions-data";
import { shapeStoreData } from "@/lib/store-data";
import { dropExactDuplicateRows } from "@/lib/department-rows";

/**
 * API -> portal contract tests.
 *
 * The bundled JSON fixtures are captured API responses, byte-identical
 * with what the API serves in online mode. The upstream chain pins the
 * same canonical dataset layer by layer: the ETL contract tests pin
 * sim engine -> ETL, the API contract tests pin ETL -> API. These tests
 * pin the final hop, API response -> portal-derived values: each loads
 * a bundled fixture, runs it through the portal's data shaper, and
 * asserts specific values computed from the known canonical dataset.
 *
 * A failure here means either a fixture drifted off the canonical
 * dataset or a shaper silently changed how it derives a value — which
 * is the signal these tests exist to surface.
 */
describe("API -> portal contract", () => {
  describe("dashboard surface", () => {
    it("shapes the canonical dashboard view model from the bundled fixtures", () => {
      const data = shapeDashboardData(
        loadAnomaliesFixture(),
        loadStoreMetricsFixture(),
        loadDimStoresFixture(),
      );

      // Full-window aggregates over all 5848 store-day rows.
      expect(data.totalSales).toBeCloseTo(456705957.38, 2);
      expect(data.totalTransactions).toBe(13476137);
      expect(data.windowStartDate).toBe("2024-01-01");
      expect(data.windowEndDate).toBe("2025-12-31");

      // Every anomaly flag is an active exception; the canonical set
      // carries 476 across all three severity levels.
      expect(data.activeExceptions).toBe(476);
      expect(data.exceptionSeverityCounts).toEqual({
        info: 135,
        warning: 272,
        critical: 69,
      });

      // Top store over the full window is store 2 (Chesterfield),
      // capped at five entries and ranked descending.
      expect(data.topStores).toHaveLength(5);
      expect(data.topStores[0].storeId).toBe("2");
      expect(data.topStores[0].storeName).toBe("Knot Shore - Chesterfield");
      expect(data.topStores[0].totalSales).toBeCloseTo(85310677.48, 2);
      for (let i = 1; i < data.topStores.length; i++) {
        expect(data.topStores[i].totalSales).toBeLessThanOrEqual(
          data.topStores[i - 1].totalSales,
        );
      }

      // The window spans two full calendar years, 731 days.
      expect(data.dailyTrend).toHaveLength(731);

      // Recent is the latest three complete months, PoP the three months
      // before and YoY the same months a year earlier. They are different
      // periods, so the two deltas are different numbers.
      expect(data.periods).not.toBeNull();
      expect(data.periods!.recent).toEqual({ start: "2025-10-01", end: "2025-12-31" });
      expect(data.periods!.pop).toEqual({ start: "2025-07-01", end: "2025-09-30" });
      expect(data.periods!.yoy).toEqual({ start: "2024-10-01", end: "2024-12-31" });
      expect(data.kpiDeltas.totalSales.popDelta).not.toBeCloseTo(
        data.kpiDeltas.totalSales.yoyDelta!,
        4,
      );
      expect(data.kpiDeltas.totalSales.popDelta).not.toBeNull();
      expect(data.kpiDeltas.totalSales.yoyDelta).not.toBeNull();
    });
  });

  describe("stores surface", () => {
    it("shapes the canonical stores index from the bundled fixtures", () => {
      const entries = shapeStoresIndexData(
        loadDimStoresFixture(),
        loadStoreMetricsFixture(),
        loadAnomaliesFixture(),
      );

      // One entry per store, sorted by store id.
      expect(entries.map((e) => e.storeId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

      // Every anomaly flag is attributed to a store, so the per-store
      // exception counts sum back to the canonical 476.
      const exceptionTotal = entries.reduce((sum, e) => sum + e.exceptionCount, 0);
      expect(exceptionTotal).toBe(476);

      // The per-store sales sum equals the dashboard's full-window
      // total: both aggregate the same store-metrics fixture.
      const salesTotal = entries.reduce((sum, e) => sum + e.totalSales, 0);
      expect(salesTotal).toBeCloseTo(456705957.38, 2);

      const store1 = entries.find((e) => e.storeId === 1)!;
      expect(store1.totalSales).toBeCloseTo(73619182.82, 2);
      expect(store1.totalTransactions).toBe(1891066);
      expect(store1.exceptionCount).toBe(42);
      expect(store1.severityCounts).toEqual({ info: 10, warning: 26, critical: 6 });

      // Store 7, the smallest urban store, carries the most flags.
      const store7 = entries.find((e) => e.storeId === 7)!;
      expect(store7.exceptionCount).toBe(86);
      expect(store7.severityCounts).toEqual({ info: 29, warning: 46, critical: 11 });
    });
  });

  describe("departments surface", () => {
    it("shapes the canonical departments index from the bundled fixture", () => {
      const { entries, windowStart, windowEnd } = shapeDepartmentsIndexData(
        loadDepartmentMetricsFixture(),
      );

      // One entry per department in the fixed 10-department taxonomy.
      expect(entries.map((e) => e.departmentId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(windowStart).toBe("2024-01-01");
      expect(windowEnd).toBe("2025-12-31");

      // Grocery (Center Store) is the largest department; it and
      // Produce both stock all eight stores. Totals are after dropping
      // the injected exact duplicate rows.
      const grocery = entries.find((e) => e.departmentId === 7)!;
      expect(grocery.departmentName).toBe("Grocery (Center Store)");
      expect(grocery.totalSales).toBeCloseTo(114178112.77, 2);
      expect(grocery.totalTransactions).toBe(3346441);
      expect(grocery.totalUnitsSold).toBe(15063131);
      expect(grocery.storeCoverage).toBe(8);

      const produce = entries.find((e) => e.departmentId === 1)!;
      expect(produce.departmentName).toBe("Produce");
      expect(produce.totalSales).toBeCloseTo(51214572.31, 2);
      expect(produce.storeCoverage).toBe(8);
    });
  });

  describe("exceptions surface", () => {
    it("shapes the canonical exceptions table from the bundled fixtures", () => {
      const data = shapeExceptionsData(loadAnomaliesFixture(), loadDimStoresFixture());

      expect(data.rows).toHaveLength(476);

      // All nine rules fire, across all eight stores and all three
      // severity levels.
      expect(data.uniqueSeverities).toEqual(["critical", "info", "warning"]);
      expect(data.uniqueRules).toEqual([
        "avg_ticket_band",
        "department_coverage",
        "department_reconciliation",
        "gross_margin_band",
        "labor_pct_band",
        "revenue_band",
        "revenue_zscore_28d",
        "transactions_band",
        "yoy_comp",
      ]);
      expect(data.uniqueStores).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

      // Rows sort by severity: every critical precedes every warning,
      // every warning precedes every info.
      const order = { critical: 0, warning: 1, info: 2 } as Record<string, number>;
      for (let i = 1; i < data.rows.length; i++) {
        expect(order[data.rows[i].severity]).toBeGreaterThanOrEqual(
          order[data.rows[i - 1].severity],
        );
      }

      // The severity filters split the 476 flags exactly as the
      // dashboard's severity breakdown does.
      expect(applyFilters(data.rows, { severities: ["critical"] })).toHaveLength(69);
      expect(applyFilters(data.rows, { severities: ["warning"] })).toHaveLength(272);
      expect(applyFilters(data.rows, { severities: ["info"] })).toHaveLength(135);
    });
  });

  describe("cross-grain reconciliation", () => {
    it("reconciles department net_sales against store total_sales", () => {
      const storeItems = loadStoreMetricsFixture().items;
      const deptItems = dropExactDuplicateRows(loadDepartmentMetricsFixture().items);

      const storeTotal = storeItems.reduce((sum, r) => sum + r.total_sales, 0);
      const deptTotal = deptItems.reduce((sum, r) => sum + r.net_sales, 0);

      // Department metrics aggregate to the store grain once the
      // injected exact duplicates are dropped. The sim's injected
      // integrity breaches and missing departments still leave a small
      // gap, well under 0.1%; a real portal aggregation bug would
      // diverge far past that.
      const relativeGap = Math.abs(storeTotal - deptTotal) / storeTotal;
      expect(relativeGap).toBeLessThan(0.001);

      // Per store-day, the department net_sales rows sum to that
      // store-day's total_sales. This holds exactly for every store-day
      // the sim did not inject a breach or drop a department on.
      const deptByKey = new Map<string, number>();
      for (const r of deptItems) {
        const key = `${r.date}|${r.store_id}`;
        deptByKey.set(key, (deptByKey.get(key) ?? 0) + r.net_sales);
      }
      let reconciled = 0;
      for (const r of storeItems) {
        const deptSum = deptByKey.get(`${r.date}|${r.store_id}`);
        if (deptSum !== undefined && Math.abs(deptSum - r.total_sales) < 0.01) {
          reconciled += 1;
        }
      }
      expect(reconciled / storeItems.length).toBeGreaterThan(0.95);
    });
  });

  describe("cross-endpoint reconciliation", () => {
    it("reconciles portal recent-window aggregates with the dashboard-summary endpoint", () => {
      const summary = loadDashboardSummaryFixture();
      const storeMetrics = loadStoreMetricsFixture();
      const inSummaryWindow = storeMetrics.items.filter(
        (r) => r.date >= summary.start_date && r.date <= summary.end_date,
      );
      const dashboard = shapeDashboardData(
        loadAnomaliesFixture(),
        { ...storeMetrics, total: inSummaryWindow.length, items: inSummaryWindow },
        loadDimStoresFixture(),
      );

      // The /dashboard-summary endpoint pre-aggregates a fixed window
      // (calendar 2025). The portal aggregates the same window itself
      // from the /store-metrics rows; the two independent paths must
      // land on the same totals.
      expect(dashboard.windowStartDate).toBe(summary.start_date);
      expect(dashboard.windowEndDate).toBe(summary.end_date);
      expect(dashboard.totalSales).toBeCloseTo(summary.total_sales, 2);
      expect(dashboard.totalTransactions).toBe(summary.total_transactions);
      expect(dashboard.avgLaborCostPct).toBeCloseTo(summary.average_labor_cost_pct!, 5);

      // The store drilldown's recent-window total for store 1 matches
      // that store's entry in the endpoint's top-stores ranking.
      const store1 = shapeStoreData(
        1,
        loadDimStoresFixture(),
        loadStoreMetricsFixture(),
        loadStoreMetricsFixture(),
        loadDepartmentMetricsFixture(),
        loadAnomaliesFixture(),
      );
      const store1Ranked = summary.top_stores_by_revenue.find((s) => s.store_id === 1)!;
      expect(store1.totalSales).toBeCloseTo(store1Ranked.total_sales, 2);
      expect(store1.totalSales).toBeCloseTo(37275001.5, 2);
      expect(store1.periodLabel).toBe("Calendar 2025");
    });
  });

  describe("detection-quality surface", () => {
    it("describes the same canonical the other fixtures carry", () => {
      // The detection-quality measurement is produced in the ETL from the
      // same run as the anomaly flags and store metrics. If its flag and
      // row totals disagree with those fixtures, the page is describing
      // a different dataset from the rest of the portal.
      const quality = loadDetectionQualityFixture();
      expect(quality.total_flags).toBe(loadAnomaliesFixture().total);
      expect(quality.total_metric_rows).toBe(loadStoreMetricsFixture().total);
      expect(quality.flag_rate).toBeCloseTo(quality.total_flags / quality.total_metric_rows, 10);
      expect(quality.false_positive_rate).toBeCloseTo(
        quality.false_positives / quality.negative_universe,
        10,
      );
      const perType = Object.values(quality.by_anomaly_type).reduce(
        (sum, t) => sum + t.injected,
        0,
      );
      expect(perType).toBe(quality.global.injected_pairs);
    });
  });
});

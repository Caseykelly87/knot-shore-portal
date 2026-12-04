import { describe, it, expect } from "vitest";
import {
  loadStoreMetricsFixture,
  loadAnomaliesFixture,
  loadDimStoresFixture,
  loadDepartmentMetricsFixture,
  loadDetectionQualityFixture,
} from "@/lib/fixture-loader";
import { shapeStoresIndexData } from "@/lib/stores-index-data";
import { shapeDepartmentsIndexData } from "@/lib/departments-index-data";
import { shapeExceptionsData, applyFilters } from "@/lib/exceptions-data";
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

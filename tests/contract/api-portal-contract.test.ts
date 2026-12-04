import { describe, it, expect } from "vitest";
import {
  loadStoreMetricsFixture,
  loadAnomaliesFixture,
  loadDimStoresFixture,
  loadDetectionQualityFixture,
} from "@/lib/fixture-loader";
import { shapeExceptionsData, applyFilters } from "@/lib/exceptions-data";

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

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  loadDimStoresFixture,
  loadAnomaliesFixture,
  loadDetectionQualityFixture,
} from "@/lib/fixture-loader";
import { applyFilters } from "@/lib/exceptions-data";
import { shapeExceptionsSummary } from "@/lib/exceptions-data-server";
import type { ExceptionsSummaryPayload } from "@/lib/api-types";

function readSnapshot<T>(relative: string): T {
  return JSON.parse(
    readFileSync(path.resolve(__dirname, "../../fixtures/api-snapshots", relative), "utf8"),
  ) as T;
}

/**
 * API -> portal contract tests on the canonical dataset.
 *
 * The page figures are the API's own (the snapshot responses offline),
 * so these do not check arithmetic. They pin what the portal itself does
 * with an answer on the known canonical data: the exceptions table's
 * order and filters, and the detection-quality fixture describing the
 * same run as the row fixtures the /api/* routes serve.
 */
describe("API -> portal contract", () => {
  describe("exceptions surface", () => {
    it("shapes the canonical exceptions table from the API snapshot", () => {
      const data = shapeExceptionsSummary(
        readSnapshot<ExceptionsSummaryPayload>("summary/exceptions.json"),
      );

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
      // One store-metrics row per store per day of the frozen window. The
      // store-metrics fixture holds only its last 90 days, so the count
      // comes from the stores and the window the snapshots were taken over.
      const { start, end } = readSnapshot<{ data_window: { start: string; end: string } }>(
        "manifest.json",
      ).data_window;
      const days = (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;
      expect(quality.total_metric_rows).toBe(loadDimStoresFixture().length * days);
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

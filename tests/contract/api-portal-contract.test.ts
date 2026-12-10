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
import { STORE_IDS } from "@/lib/generated/chain-ids";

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

      // The API returns the newest 1,000 of the window's 1,289 flags and
      // says so.
      expect(data.totalFlags).toBe(1289);
      expect(data.truncated).toBe(true);
      expect(data.rows).toHaveLength(1000);

      // All nine rules fire, across every store and all three severity
      // levels.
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
      expect(data.uniqueStores).toEqual([...STORE_IDS]);

      // Rows sort by severity: every critical precedes every warning,
      // every warning precedes every info.
      const order = { critical: 0, warning: 1, info: 2 } as Record<string, number>;
      for (let i = 1; i < data.rows.length; i++) {
        expect(order[data.rows[i].severity]).toBeGreaterThanOrEqual(
          order[data.rows[i - 1].severity],
        );
      }

      // The severity filters split the 1,000 rows held, counted from the
      // snapshot's items with a separate script.
      expect(applyFilters(data.rows, { severities: ["critical"] })).toHaveLength(117);
      expect(applyFilters(data.rows, { severities: ["warning"] })).toHaveLength(632);
      expect(applyFilters(data.rows, { severities: ["info"] })).toHaveLength(251);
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
      // One store-metrics row per store-day traded in the frozen window.
      // Stores open part-way through, so the count is the API's store-days
      // over the same window, not stores times days.
      const exceptions = readSnapshot<ExceptionsSummaryPayload>("summary/exceptions.json");
      expect(quality.total_metric_rows).toBe(exceptions.store_days);
      expect(loadDimStoresFixture().map((s) => s.store_id)).toEqual([...STORE_IDS]);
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

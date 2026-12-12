import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import {
  loadDimStoresFixture,
  loadAnomaliesFixture,
  loadDetectionQualityFixture,
} from "@/lib/fixture-loader";
import { queryExceptionsSnapshot, withAllFlags } from "@/lib/exceptions-data";
import { EXCEPTIONS_PAGE_SIZE } from "@/lib/exceptions-query";
import { RULE_CATALOG } from "@/lib/rule-catalog";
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
 * with an answer on the known canonical data: the exceptions page's
 * order and filters answered offline, and the detection-quality fixture describing the
 * same run as the row fixtures the /api/* routes serve.
 */
describe("API -> portal contract", () => {
  describe("exceptions surface", () => {
    it("answers the page's queries from the API snapshot in the API's order", () => {
      const snapshot = readSnapshot<ExceptionsSummaryPayload>("summary/exceptions.json");

      // The snapshot is the API's default answer: the newest 1,000 of the
      // window's 1,289 flags, with counts and filter values over all of them.
      expect(snapshot.total).toBe(1289);
      expect(snapshot.items).toHaveLength(1000);
      const counts = snapshot.severity_counts;
      expect(counts.info + counts.warning + counts.critical).toBe(1289);
      expect(snapshot.rule_ids).toEqual(Object.keys(RULE_CATALOG).sort());
      expect(snapshot.store_ids).toEqual([...STORE_IDS]);

      // Answering the default query from it gives back the API's own first
      // page: same rows, same order.
      const first = queryExceptionsSnapshot(snapshot, { page: 1 });
      expect(first.items).toEqual(snapshot.items.slice(0, EXCEPTIONS_PAGE_SIZE));

      // The severity filter splits the 1,000 rows held, counted from the
      // snapshot's items with a separate script.
      const total = (severity: "critical" | "warning" | "info") =>
        queryExceptionsSnapshot(snapshot, { page: 1, severity }).total;
      expect([total("critical"), total("warning"), total("info")]).toEqual([117, 632, 251]);
    });

    it("has every flag of the snapshot's window in the flag file, the newest of them equal to the snapshot's rows", () => {
      // The offline page answers from the flag file (withAllFlags), so it
      // must be the same flags as the snapshot, not another run or chain.
      const snapshot = readSnapshot<ExceptionsSummaryPayload>("summary/exceptions.json");
      const flags = loadAnomaliesFixture();
      expect(flags.total).toBe(snapshot.total);
      expect(flags.items).toHaveLength(snapshot.total);
      const counts = { info: 0, warning: 0, critical: 0 };
      for (const f of flags.items) counts[f.severity_level as keyof typeof counts] += 1;
      expect(counts).toEqual(snapshot.severity_counts);

      const named = withAllFlags(snapshot, flags, new Map(snapshot.items.map((i) => [i.store_id, i.store_name ?? ""])));
      expect(named.items.slice(0, snapshot.items.length)).toEqual(snapshot.items);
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

import { describe, it, expect } from "vitest";
import { shapeStoreData, shapeStoreSummary } from "@/lib/store-data";
import type { StoreSummaryPayload } from "@/lib/api-types";
import storeMetrics from "@/fixtures/store-metrics.json";
import departmentMetrics from "@/fixtures/department-metrics.json";
import anomalies from "@/fixtures/anomalies.json";
import dimStores from "@/fixtures/dim-stores.json";
import { field, readSnapshot, rounded, type Precision } from "../support/snapshot-proof";

// Sales to the cent; the labor ratio and department shares to 6 places.
const precision: Precision = (path) => {
  const name = field(path);
  if (name === "avgLaborCostPct" || name === "revenueShare") return 6;
  if (name.endsWith("Sales")) return 2;
  return null;
};

const storeIds = readSnapshot<{ store_ids: number[] }>("manifest.json").store_ids;

describe("store drilldown: the API snapshots against the offline shaper", () => {
  it("covers every store", () => {
    expect(storeIds).toEqual((dimStores as Array<{ store_id: number }>).map((s) => s.store_id));
  });

  it.each(storeIds)("gives the same view for store %i", (storeId) => {
    const fromShaper = shapeStoreData(
      storeId,
      dimStores as never,
      storeMetrics as never,
      storeMetrics as never,
      departmentMetrics as never,
      anomalies as never,
    );
    const fromSnapshot = shapeStoreSummary(
      readSnapshot<StoreSummaryPayload>(`summary/stores/${storeId}.json`),
    );

    expect(rounded(fromSnapshot, precision)).toEqual(rounded(fromShaper, precision));
  });
});

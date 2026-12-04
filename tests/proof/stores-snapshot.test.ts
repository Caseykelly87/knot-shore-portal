import { describe, it, expect } from "vitest";
import { shapeStoresIndexData, shapeStoresSummary } from "@/lib/stores-index-data";
import type { StoresSummaryPayload } from "@/lib/api-types";
import storeMetrics from "@/fixtures/store-metrics.json";
import anomalies from "@/fixtures/anomalies.json";
import dimStores from "@/fixtures/dim-stores.json";
import { field, readSnapshot, rounded, type Precision } from "../support/snapshot-proof";

const precision: Precision = (path) => (field(path) === "totalSales" ? 2 : null);

describe("stores index: the API snapshot against the offline shaper", () => {
  it("gives the same entries", () => {
    const fromShaper = shapeStoresIndexData(dimStores as never, storeMetrics as never, anomalies as never);
    const fromSnapshot = shapeStoresSummary(readSnapshot<StoresSummaryPayload>("summary/stores.json"));

    expect(fromSnapshot.length).toBeGreaterThan(0);
    expect(rounded(fromSnapshot, precision)).toEqual(rounded(fromShaper, precision));
  });
});

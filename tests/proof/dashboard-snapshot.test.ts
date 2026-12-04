import { describe, it, expect } from "vitest";
import { shapeDashboardData, shapeDashboardSummary } from "@/lib/dashboard-data";
import type { DashboardSummaryPayload } from "@/lib/api-types";
import storeMetrics from "@/fixtures/store-metrics.json";
import anomalies from "@/fixtures/anomalies.json";
import dimStores from "@/fixtures/dim-stores.json";
import { field, readSnapshot, rounded, roundHalfAway, type Precision } from "../support/snapshot-proof";

// Money to 2 places, the labor ratio to 6, changes as the page shows them.
const precision: Precision = (path) => {
  const name = field(path);
  if (name.endsWith("Delta")) return "change";
  if (path.includes("avgLaborCostPct")) return 6;
  if (name === "totalSales" || name === "avgSalesPerStore" || name === "recent" || name === "pop" || name === "yoy") {
    return 2;
  }
  return null;
};

describe("dashboard: the API snapshot against the offline shaper", () => {
  it("rounds half away from zero on the decimal digits", () => {
    expect(roundHalfAway(0.125, 2)).toBe(0.13);
    expect(roundHalfAway(-0.125, 2)).toBe(-0.13);
    expect(roundHalfAway(1.005, 2)).toBe(1.01);
    expect(roundHalfAway(0.1234565, 6)).toBe(0.123457);
    expect(roundHalfAway(456705957.38000005, 2)).toBe(456705957.38);
  });

  it("gives the same dashboard view", () => {
    const fromShaper = shapeDashboardData(
      anomalies as never,
      storeMetrics as never,
      dimStores as never,
    );
    const fromSnapshot = shapeDashboardSummary(
      readSnapshot<DashboardSummaryPayload>("summary/dashboard.json"),
    );

    expect(rounded(fromSnapshot, precision)).toEqual(rounded(fromShaper, precision));
  });
});

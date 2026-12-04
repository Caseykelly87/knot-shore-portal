import { describe, it, expect } from "vitest";
import { shapeDepartmentData, shapeDepartmentSummary } from "@/lib/department-data";
import type { DepartmentSummaryPayload } from "@/lib/api-types";
import departmentMetrics from "@/fixtures/department-metrics.json";
import dimStores from "@/fixtures/dim-stores.json";
import { field, readSnapshot, rounded, type Precision } from "../support/snapshot-proof";

// Sales to the cent, ratios to 6 places, changes as the page shows them.
const precision: Precision = (path) => {
  const name = field(path);
  if (path.startsWith("kpiDeltas.")) return "change";
  if (name === "avgGrossMarginPct" || name === "revenueShare") return 6;
  if (name === "totalSales" || name === "avgDailySales") return 2;
  return null;
};

const departmentIds = readSnapshot<{ department_ids: number[] }>("manifest.json").department_ids;

describe("department drilldown: the API snapshots against the offline shaper", () => {
  it.each(departmentIds)("gives the same view for department %i", (departmentId) => {
    const fromShaper = shapeDepartmentData(departmentId, departmentMetrics as never, dimStores as never);
    const fromSnapshot = shapeDepartmentSummary(
      readSnapshot<DepartmentSummaryPayload>(`summary/departments/${departmentId}.json`),
    );

    expect(rounded(fromSnapshot, precision)).toEqual(rounded(fromShaper, precision));
  });
});

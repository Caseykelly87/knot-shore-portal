import { describe, it, expect } from "vitest";
import { shapeDepartmentsIndexData, shapeDepartmentsSummary } from "@/lib/departments-index-data";
import type { DepartmentsSummaryPayload } from "@/lib/api-types";
import departmentMetrics from "@/fixtures/department-metrics.json";
import { field, readSnapshot, rounded, type Precision } from "../support/snapshot-proof";

const precision: Precision = (path) => {
  const name = field(path);
  if (name === "avgGrossMarginPct") return 6;
  if (name === "totalSales") return 2;
  return null;
};

describe("departments index: the API snapshot against the offline shaper", () => {
  it("gives the same entries and window", () => {
    const fromShaper = shapeDepartmentsIndexData(departmentMetrics as never);
    const fromSnapshot = shapeDepartmentsSummary(
      readSnapshot<DepartmentsSummaryPayload>("summary/departments.json"),
    );

    expect(fromSnapshot.entries.length).toBeGreaterThan(0);
    expect(rounded(fromSnapshot, precision)).toEqual(rounded(fromShaper, precision));
  });
});

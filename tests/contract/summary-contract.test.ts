import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { fetchDashboardData } from "@/lib/dashboard-data";
import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import "../support/warm-fixtures";

/**
 * On the frozen window the API's summary endpoints and the portal's
 * offline shapers must give the same figures, so a page looks the same
 * online and offline. These are the values the API contract publishes
 * for its bundled fixtures (money to 2 decimals, ratios to 6); the
 * portal's offline figures must round to them.
 */

beforeEach(() => vi.stubEnv("API_MODE", "offline"));
afterEach(() => vi.unstubAllEnvs());

const money = (v: number) => Math.round(v * 100) / 100;
const ratio = (v: number) => Math.round(v * 1e6) / 1e6;

describe("offline figures against the API's published frozen-window values", () => {
  it("dashboard", async () => {
    const d = await fetchDashboardData();
    expect([d.windowStartDate, d.windowEndDate]).toEqual(["2024-01-01", "2025-12-31"]);
    expect(money(d.totalSales)).toBe(456705957.38);
    expect(d.totalTransactions).toBe(13476137);
    expect(ratio(d.avgLaborCostPct)).toBe(0.11852);
    expect(d.activeExceptions).toBe(476);
    expect(d.exceptionSeverityCounts).toEqual({ info: 135, warning: 272, critical: 69 });
    expect(d.topStores[0].storeId).toBe("2");
    expect(money(d.topStores[0].totalSales)).toBe(85310677.48);
    expect(d.periods?.recent).toEqual({ start: "2025-10-01", end: "2025-12-31" });
    expect(money(d.kpiDeltas.totalSales.recent)).toBe(61843916.77);
    expect(d.tradeAreaSummaries[0].tradeArea).toBe("suburban-family");
    expect(money(d.tradeAreaSummaries[0].totalSales)).toBe(224925609.11);
  });

  it("departments", async () => {
    const d = await fetchDepartmentsIndexData();
    const produce = d.entries[0];
    expect(money(produce.totalSales)).toBe(51214572.31);
    expect(produce.totalTransactions).toBe(1502545);
    expect(produce.totalUnitsSold).toBe(4807680);
    expect(produce.storeCoverage).toBe(8);
    expect(ratio(produce.avgGrossMarginPct)).toBe(0.453733);
  });
});

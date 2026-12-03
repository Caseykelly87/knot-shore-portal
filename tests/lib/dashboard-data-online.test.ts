import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { fetchDashboardData } from "@/lib/dashboard-data";
import { API_BASE, dashboardSummary, stubApi } from "../support/summary-samples";
import "../support/warm-fixtures";

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchDashboardData in online mode", () => {
  it("builds the dashboard from one call to the summary endpoint", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchDashboardData();

    expect(api.calls.map((c) => c.url)).toEqual([`${API_BASE}/summary/dashboard`]);
    expect(data.totalSales).toBe(1000.5);
    expect(data.totalTransactions).toBe(40);
    expect(data.activeExceptions).toBe(3);
    expect(data.avgLaborCostPct).toBe(0.12);
    expect(data.exceptionSeverityCounts).toEqual({ info: 1, warning: 1, critical: 1 });
    expect(data.dailyTrend).toEqual([
      { date: "2026-03-30", totalSales: 400.25 },
      { date: "2026-03-31", totalSales: 600.25 },
    ]);
    expect(data.topStores[0]).toEqual({
      storeId: "2",
      storeName: "Knot Shore - Chesterfield",
      totalSales: 600.25,
    });
    expect(data.windowStartDate).toBe("2024-01-01");
    expect(data.windowEndDate).toBe("2026-03-31");
    expect(data.tradeAreaSummaries[1]).toEqual({
      tradeArea: "urban-dense",
      storeCount: 1,
      totalSales: 600.25,
      avgSalesPerStore: 600.25,
      totalExceptions: 2,
    });
  });

  it("takes the comparison periods from the API and computes the deltas itself", async () => {
    vi.stubGlobal("fetch", stubApi().fetchMock);

    const data = await fetchDashboardData();

    expect(data.periods).toEqual({
      recent: { start: "2026-01-01", end: "2026-03-31" },
      pop: { start: "2025-10-01", end: "2025-12-31" },
      yoy: { start: "2025-01-01", end: "2025-03-31" },
    });
    expect(data.kpiDeltas.totalSales).toEqual({ recent: 300, pop: 200, yoy: 250, popDelta: 0.5, yoyDelta: 0.2 });
    expect(data.kpiDeltas.activeExceptions.popDelta).toBe(-0.5);
    // A zero baseline has no meaningful proportional change.
    expect(data.kpiDeltas.activeExceptions.yoyDelta).toBeNull();
    expect(data.kpiDeltas.avgLaborCostPct.popDelta).toBeCloseTo(-0.5);
    // No labor values in the YoY period: same as offline, a zero baseline.
    expect(data.kpiDeltas.avgLaborCostPct.yoy).toBe(0);
    expect(data.kpiDeltas.avgLaborCostPct.yoyDelta).toBeNull();
  });

  it("reports the API's freshness with the data", async () => {
    vi.stubGlobal(
      "fetch",
      stubApi({
        "/summary/dashboard": {
          ...dashboardSummary,
          freshness: { ...dashboardSummary.freshness, stale: true },
        },
      }).fetchMock,
    );

    const data = await fetchDashboardData();

    expect(data.freshness).toEqual({
      source: "database",
      dataThrough: "2026-03-31",
      stale: true,
      portalReason: null,
    });
  });

  it("falls back to the portal fixtures, unchanged, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const fallback = await fetchDashboardData();

    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchDashboardData();

    expect({ ...fallback, freshness: null }).toEqual({ ...offline, freshness: null });
    expect(fallback.freshness).toEqual({
      source: "portal-fixture",
      dataThrough: "2025-12-31",
      stale: false,
      portalReason: "upstream_failed",
    });
  });
});

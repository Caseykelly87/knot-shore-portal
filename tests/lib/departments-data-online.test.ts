import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import { fetchDepartmentData } from "@/lib/department-data";
import { NotFoundError } from "@/lib/errors";
import "../support/warm-fixtures";
import {
  API_BASE,
  departmentSummary,
  departmentsSummary,
  sampleRoutes,
  stubApi,
} from "../support/summary-samples";

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchDepartmentsIndexData in online mode", () => {
  it("reads the department aggregate and the store count, not department rows", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchDepartmentsIndexData();

    expect(api.calls.map((c) => c.url).sort()).toEqual([
      `${API_BASE}/dim-stores`,
      `${API_BASE}/summary/departments`,
    ]);
    expect(api.calls.some((c) => c.url.includes("department-metrics"))).toBe(false);
    expect(data.windowStart).toBe("2024-01-01");
    expect(data.windowEnd).toBe("2026-03-31");
    expect(data.totalStores).toBe(2);
    // Every department in the reference list is shown; one with no rows is zero.
    expect(data.entries.map((e) => e.departmentId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(data.entries[2]).toEqual({
      departmentId: 3,
      departmentName: "Dairy & Eggs",
      totalSales: 300,
      totalTransactions: 30,
      totalUnitsSold: 60,
      storeCoverage: 1,
      avgGrossMarginPct: 0.25,
    });
    expect(data.entries[1].totalSales).toBe(0);
  });

  it("shows the API's sales-weighted margin as it is", async () => {
    vi.stubGlobal("fetch", stubApi().fetchMock);
    const data = await fetchDepartmentsIndexData();
    expect(data.entries[0].avgGrossMarginPct).toBe(0.42);
  });

  it("shows a zero margin for a department without sales, as offline", async () => {
    const routes = sampleRoutes();
    routes["/summary/departments"] = {
      ...departmentsSummary,
      departments: [{ ...departmentsSummary.departments[0], net_sales: 0, gross_margin_pct: null }],
    };
    vi.stubGlobal("fetch", stubApi(routes).fetchMock);
    const data = await fetchDepartmentsIndexData();
    expect(data.entries[0].avgGrossMarginPct).toBe(0);
  });

  it("falls back to the portal fixtures, unchanged, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const fallback = await fetchDepartmentsIndexData();
    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchDepartmentsIndexData();

    expect({ ...fallback, freshness: null }).toEqual({ ...offline, freshness: null });
    expect(offline.totalStores).toBe(8);
    expect(fallback.freshness.portalReason).toBe("upstream_failed");
  });
});

describe("fetchDepartmentData in online mode", () => {
  it("reads one department summary", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchDepartmentData(3);

    expect(api.calls.map((c) => c.url)).toEqual([`${API_BASE}/summary/departments/3`]);
    expect(data).toMatchObject({
      departmentId: 3,
      departmentName: "Dairy & Eggs",
      totalSales: 300,
      totalTransactions: 30,
      totalUnitsSold: 60,
      avgGrossMarginPct: 0.25,
      storeCoverage: 1,
      totalStores: 2,
      avgDailySales: 150,
      revenueShare: 0.3,
      windowStart: "2024-01-01",
      windowEnd: "2026-03-31",
    });
    expect(data.kpiDeltas.totalSales.pop).toBeCloseTo(0.2);
    expect(data.kpiDeltas.revenueShare.pop).toBeCloseTo(0.2);
    expect(data.kpiDeltas.totalSales.yoy).toBeNull();
    expect(data.byStore).toEqual([
      {
        storeId: 2,
        storeName: "Knot Shore - Chesterfield",
        tradeAreaProfile: "urban-dense",
        totalSales: 300,
        totalTransactions: 30,
      },
    ]);
    expect(data.trend).toEqual([
      { date: "2026-03-30", totalSales: 140 },
      { date: "2026-03-31", totalSales: 160 },
    ]);
  });

  it("shows a zero margin when the department has no sales", async () => {
    const routes = sampleRoutes();
    routes["/summary/departments/3"] = {
      ...departmentSummary,
      totals: { ...departmentSummary.totals, net_sales: 0, gross_margin_pct: null },
    };
    vi.stubGlobal("fetch", stubApi(routes).fetchMock);
    const data = await fetchDepartmentData(3);
    expect(data.avgGrossMarginPct).toBe(0);
  });

  it.each([404, 422])("treats a %i for the department as not found", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status })));
    await expect(fetchDepartmentData(3)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("falls back to the portal fixtures, unchanged, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 500 })));
    const fallback = await fetchDepartmentData(3);
    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchDepartmentData(3);

    expect({ ...fallback, freshness: null }).toEqual({ ...offline, freshness: null });
  });
});

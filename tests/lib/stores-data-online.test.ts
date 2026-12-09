import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { fetchStoresIndexData } from "@/lib/stores-index-data";
import { fetchStoreData } from "@/lib/store-data";
import { NoOfflineCopyError, NotFoundError } from "@/lib/errors";
import { API_BASE, sampleRoutes, storeSummary, stubApi } from "../support/summary-samples";

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchStoresIndexData in online mode", () => {
  it("builds the index from one call to /summary/stores", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const { entries, freshness } = await fetchStoresIndexData();

    expect(api.calls.map((c) => c.url)).toEqual([`${API_BASE}/summary/stores`]);
    expect(entries[1]).toEqual({
      storeId: 2,
      storeName: "Knot Shore - Chesterfield",
      tradeAreaProfile: "urban-dense",
      street: "Chesterfield Airport Rd",
      subdivision: "Chesterfield Valley",
      city: "Chesterfield",
      region: "St. Louis County West",
      openDate: "2012-01-01",
      totalSales: 600.25,
      totalTransactions: 25,
      exceptionCount: 2,
      severityCounts: { info: 0, warning: 1, critical: 1 },
    });
    expect(freshness.source).toBe("database");
  });

  it("falls back to the portal fixtures, unchanged, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const fallback = await fetchStoresIndexData();
    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchStoresIndexData();

    expect(fallback.entries).toEqual(offline.entries);
    expect(fallback.freshness.portalReason).toBe("upstream_failed");
    expect(offline.freshness.portalReason).toBe("offline");
  });
});

describe("fetchStoreData in online mode", () => {
  it("resolves the id against the store dimension, then reads the store summary", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchStoreData(2);

    expect(api.calls.map((c) => c.url).sort()).toEqual([
      `${API_BASE}/dim-stores`,
      `${API_BASE}/summary/stores/2`,
    ]);
    expect(data.storeName).toBe("Knot Shore - Chesterfield");
    expect(data.currentYear).toBe(2026);
    expect(data.priorYear).toBe(2025);
    expect(data.periodLabel).toBe("Jan to Mar 2026");
    expect(data.totalSales).toBe(600.25);
    expect(data.totalTransactions).toBe(25);
    expect(data.avgLaborCostPct).toBe(0.11);
    expect(data.activeExceptions).toBe(2);
    expect(data.yoyTrend).toEqual([
      { monthDay: "Mar 30", currentYearSales: 300, priorYearSales: 280 },
      { monthDay: "Mar 31", currentYearSales: 300.25, priorYearSales: null },
    ]);
    expect(data.departmentMix[1]).toEqual({
      departmentId: 2,
      departmentName: "Meat & Seafood",
      totalSales: 300,
      revenueShare: 0.3,
    });
    // Top five by sales; the tie at 100 keeps department order.
    expect(data.topDepartments.map((d) => d.departmentId)).toEqual([2, 4, 5, 1, 6]);
    expect(data.anomalies.map((a) => [a.date, a.ruleId, a.severity])).toEqual([
      ["2026-03-30", "avg_ticket_band", "warning"],
      ["2026-03-31", "labor_pct_band", "critical"],
    ]);
    expect(data.anomalies[0].description).not.toBe("");
    expect(data.freshness.dataThrough).toBe("2026-03-31");
  });

  it("answers an id missing from the dimension with not found", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    await expect(fetchStoreData(99)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("answers not found when the dimension lacks the id even if the summary answers", async () => {
    const routes = sampleRoutes();
    routes["/summary/stores/9"] = { ...storeSummary, store: { ...storeSummary.store, store_id: 9 } };
    vi.stubGlobal("fetch", stubApi(routes).fetchMock);

    await expect(fetchStoreData(9)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("requests the dimension and the store summary at the same time", async () => {
    vi.useFakeTimers();
    const api = stubApi();
    vi.stubGlobal(
      "fetch",
      (input: string, init?: RequestInit) =>
        new Promise<Response>((resolve) => setTimeout(() => resolve(api.fetchMock(input, init)), 3000)),
    );

    let done = false;
    const pending = fetchStoreData(2).then((d) => {
      done = true;
      return d;
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toBe(true);
    expect((await pending).freshness.source).toBe("database");
    vi.useRealTimers();
  });

  it.each([404, 422])("treats a %i from the store summary as not found", async (status) => {
    const routes = sampleRoutes();
    delete routes["/summary/stores/2"];
    const api = stubApi(routes);
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
      input.endsWith("/summary/stores/2")
        ? new Response(JSON.stringify({ detail: "x" }), { status })
        : api.fetchMock(input, init),
    );

    await expect(fetchStoreData(2)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("falls back to the portal fixtures, unchanged, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    const fallback = await fetchStoreData(7);
    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchStoreData(7);

    expect({ ...fallback, freshness: null }).toEqual({ ...offline, freshness: null });
    expect(fallback.freshness.portalReason).toBe("upstream_failed");
  });

  it("still answers not found for an unknown id when it falls back", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(fetchStoreData(99)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("fetchStoreData for a store the snapshots do not hold", () => {
  // Store 25 opens in April 2026, after the frozen window the snapshots
  // were taken over, so a live build can be asked for it and the offline
  // copy cannot answer.
  it("is not a 404 when the API fails: the store may have opened after the build", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(fetchStoreData(25)).rejects.toBeInstanceOf(NoOfflineCopyError);
  });

  it("is a 404 offline, where the snapshots are the whole data", async () => {
    vi.stubEnv("API_MODE", "offline");
    await expect(fetchStoreData(25)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("is a 404 when the API says the store is not open", async () => {
    vi.stubGlobal("fetch", stubApi().fetchMock);
    await expect(fetchStoreData(25)).rejects.toBeInstanceOf(NotFoundError);
  });
});

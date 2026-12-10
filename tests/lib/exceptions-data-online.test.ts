import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { fetchExceptionsData } from "@/lib/exceptions-data-server";
import { API_BASE, exceptionsSummary, sampleRoutes, stubApi } from "../support/summary-samples";

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("fetchExceptionsData in online mode", () => {
  it("reads every flag from one call to /summary/exceptions", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsData();

    expect(api.calls.map((c) => c.url)).toEqual([`${API_BASE}/summary/exceptions`]);
    expect(data.rows.map((r) => [r.severity, r.date, r.storeName])).toEqual([
      ["critical", "2026-03-31", "Knot Shore - Chesterfield"],
      ["warning", "2026-03-30", "Knot Shore - Kirkwood"],
    ]);
    expect(data.storeNamesById).toEqual({ 1: "Knot Shore - Kirkwood", 2: "Knot Shore - Chesterfield" });
    expect(data.totalFlags).toBe(1500);
    expect(data.truncated).toBe(true);
    expect(data.storeCount).toBe(2);
    expect(data.storeDays).toBe(4);
    expect(data.windowStart).toBe("2026-03-30");
    expect(data.windowEnd).toBe("2026-03-31");
    expect(data.freshness.source).toBe("database");
  });

  it("treats an answer without a truncated field as complete", async () => {
    const { truncated: _absent, ...withoutFlag } = exceptionsSummary;
    const api = stubApi({ ...sampleRoutes(), "/summary/exceptions": withoutFlag });
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsData();

    expect(data.truncated).toBe(false);
    expect(data.rows).toHaveLength(2);
  });

  it("names a flagged store by its id when the API has no name for it", async () => {
    const items = exceptionsSummary.items.map((item) =>
      item.store_id === 2 ? { ...item, store_name: null } : item,
    );
    const api = stubApi({ ...sampleRoutes(), "/summary/exceptions": { ...exceptionsSummary, items } });
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsData();

    expect(data.rows.find((r) => r.storeId === 2)?.storeName).toBe("Store 2");
    expect(data.storeNamesById).toEqual({ 1: "Knot Shore - Kirkwood" });
  });

  it("reports the newest 1,000 of the snapshot's flags, truncated, offline", async () => {
    vi.stubEnv("API_MODE", "offline");
    const data = await fetchExceptionsData();
    expect(data.totalFlags).toBe(1289);
    expect(data.rows).toHaveLength(1000);
    expect(data.truncated).toBe(true);
    expect(data.storeCount).toBe(24);
    expect(data.storeDays).toBe(16081);
    expect(data.windowEnd! <= "2025-12-31").toBe(true);
  });

  it("falls back to the portal fixtures, unchanged, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const fallback = await fetchExceptionsData();
    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchExceptionsData();

    expect({ ...fallback, freshness: null }).toEqual({ ...offline, freshness: null });
    expect(fallback.freshness.portalReason).toBe("upstream_failed");
  });
});

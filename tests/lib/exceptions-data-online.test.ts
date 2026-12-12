import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { fetchExceptionsPage } from "@/lib/exceptions-data-server";
import { EXCEPTIONS_PAGE_SIZE, exceptionsApiPath } from "@/lib/exceptions-query";
import { API_BASE, exceptionsSummary, sampleRoutes, stubApi } from "../support/summary-samples";

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const DEFAULT_PATH = exceptionsApiPath({ page: 1 });

describe("fetchExceptionsPage in online mode", () => {
  it("asks the API for one page of flags and the store names, nothing more", async () => {
    const api = stubApi();
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsPage({ page: 1 });

    expect(api.calls.map((c) => c.url).sort()).toEqual(
      [`${API_BASE}${DEFAULT_PATH}`, `${API_BASE}/summary/stores`].sort(),
    );
    expect(data.rows.map((r) => [r.date, r.storeName, r.severity])).toEqual([
      ["2026-03-31", "Knot Shore - Chesterfield", "critical"],
      ["2026-03-30", "Knot Shore - Kirkwood", "warning"],
    ]);
    expect(data.total).toBe(1500);
    expect(data.pageCount).toBe(Math.ceil(1500 / EXCEPTIONS_PAGE_SIZE));
    expect(data.window).toEqual({
      severityCounts: { info: 1000, warning: 400, critical: 100 },
      total: 1500,
      storeDays: 4,
      start: "2026-03-30",
      end: "2026-03-31",
    });
    expect(data.ruleOptions).toEqual(["avg_ticket_band", "labor_pct_band"]);
    expect(data.offlineCopy).toBeNull();
    expect(data.freshness.source).toBe("database");
  });

  it("sends the filters and page from the URL as the API's query parameters", async () => {
    const query = { page: 2, severity: "critical" as const, ruleId: "labor_pct_band", storeId: 2 };
    const path = exceptionsApiPath(query);
    const api = stubApi({ ...sampleRoutes(), [path]: { ...exceptionsSummary, total: 51, items: [] } });
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsPage(query);

    expect(api.calls.map((c) => c.url)).toContain(`${API_BASE}${path}`);
    expect(path).toContain("severity=critical");
    expect(path).toContain("rule_id=labor_pct_band");
    expect(path).toContain("store_id=2");
    expect(path).toContain(`offset=${EXCEPTIONS_PAGE_SIZE}`);
    expect(data.total).toBe(51);
    expect(data.pageCount).toBe(2);
    expect(data.query).toEqual(query);
  });

  it("names every store in the filter, including stores with no flag on this page", async () => {
    const api = stubApi({
      ...sampleRoutes(),
      [DEFAULT_PATH]: { ...exceptionsSummary, store_ids: [1, 2, 5], items: [] },
    });
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsPage({ page: 1 });

    expect(data.storeOptions).toEqual([
      { id: 1, name: "Knot Shore - Kirkwood" },
      { id: 2, name: "Knot Shore - Chesterfield" },
      // Not in /summary/stores (closed, or not yet open there).
      { id: 5, name: "Store 5" },
    ]);
  });

  it("keeps a filter value from the URL in the options even when the window has no flag for it", async () => {
    const query = { page: 1, ruleId: "no_such_rule", storeId: 77 };
    const api = stubApi({ ...sampleRoutes(), [exceptionsApiPath(query)]: { ...exceptionsSummary, total: 0, items: [] } });
    vi.stubGlobal("fetch", api.fetchMock);

    const data = await fetchExceptionsPage(query);

    expect(data.rows).toEqual([]);
    expect(data.pageCount).toBe(0);
    expect(data.ruleOptions).toContain("no_such_rule");
    expect(data.storeOptions.map((s) => s.id)).toContain(77);
  });

  it("falls back to the portal's snapshot, filtered the same way, when the API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const query = { page: 1, severity: "critical" as const };
    const fallback = await fetchExceptionsPage(query);
    vi.stubEnv("API_MODE", "offline");
    const offline = await fetchExceptionsPage(query);

    expect({ ...fallback, freshness: null }).toEqual({ ...offline, freshness: null });
    expect(fallback.freshness.portalReason).toBe("upstream_failed");
  });

  it("falls back when the API rejects the query instead of showing an error page", async () => {
    const api = stubApi({ ...sampleRoutes() });
    vi.stubGlobal("fetch", api.fetchMock);
    // The stub answers 404 for a path it does not know, like an API without the filters would 422.
    const data = await fetchExceptionsPage({ page: 1, severity: "info" });
    expect(data.freshness.portalReason).toBe("upstream_failed");
  });
});

describe("fetchExceptionsPage in offline mode", () => {
  beforeEach(() => vi.stubEnv("API_MODE", "offline"));

  it("pages every flag of the window and says the copy holds all of them", async () => {
    const data = await fetchExceptionsPage({ page: 1 });
    expect(data.rows).toHaveLength(EXCEPTIONS_PAGE_SIZE);
    expect(data.total).toBe(1289);
    expect(data.offlineCopy).toEqual({ start: "2024-01-01", end: "2025-12-31", held: 1289, of: 1289, range: "inside" });
    expect(data.window.total).toBe(1289);
    expect(data.window.storeDays).toBe(16081);
    expect(data.storeOptions).toHaveLength(24);
    expect(data.storeOptions.every((s) => !s.name.startsWith("Store "))).toBe(true);
  });

  it("filters by severity with the window's own counts: 158 / 791 / 340", async () => {
    const totals = await Promise.all(
      (["critical", "warning", "info"] as const).map(async (severity) => (await fetchExceptionsPage({ page: 1, severity })).total),
    );
    expect(totals).toEqual([158, 791, 340]);
  });

  it("returns a page past the end as empty, with the total and page count intact", async () => {
    const data = await fetchExceptionsPage({ page: 500 });
    expect(data.rows).toEqual([]);
    expect(data.total).toBe(1289);
    expect(data.pageCount).toBe(Math.ceil(1289 / EXCEPTIONS_PAGE_SIZE));
  });
});

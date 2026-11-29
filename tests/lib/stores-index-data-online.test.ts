import { describe, it, expect, afterEach, vi } from "vitest";

vi.mock("@/lib/get-base-url", () => ({
  getBaseUrl: vi.fn(() => "http://portal.test"),
}));

import { fetchStoresIndexData } from "@/lib/stores-index-data";

/**
 * Online mode reads the portal's own /api/* routes, which relay the
 * upstream API. The API rejects any limit above 200 with a 422, so the
 * /stores index must page through anomalies and store metrics like
 * every other online fetcher. This fake upstream enforces that cap.
 */

const API_MAX_LIMIT = 200;

const dimStores = [
  { store_id: 1, store_name: "Store One", trade_area_profile: "urban-dense" },
  { store_id: 2, store_name: "Store Two", trade_area_profile: "value-market" },
];

// 250 anomalies: more than one page. Store 1 gets 150, store 2 gets 100.
const anomalies = Array.from({ length: 250 }, (_, i) => ({
  date: "2025-01-01",
  store_id: i < 150 ? 1 : 2,
  severity_level: i % 10 === 0 ? "critical" : "info",
}));

const storeMetrics = [
  { date: "2025-01-01", store_id: 1, total_sales: 1000, transaction_count: 10, labor_cost_pct: 0.1 },
  { date: "2025-01-01", store_id: 2, total_sales: 500, transaction_count: 5, labor_cost_pct: 0.1 },
];

function page<T>(rows: T[], url: URL): Response {
  const limit = Number(url.searchParams.get("limit") ?? "50");
  const offset = Number(url.searchParams.get("offset") ?? "0");
  if (limit > API_MAX_LIMIT) {
    return new Response(JSON.stringify({ detail: "limit too large" }), { status: 422 });
  }
  const body = { total: rows.length, limit, offset, items: rows.slice(offset, offset + limit) };
  return new Response(JSON.stringify(body), { status: 200 });
}

describe("fetchStoresIndexData in online mode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("pages through anomalies within the API's 200-row limit and counts every one", async () => {
    vi.stubEnv("API_MODE", "online");
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        requested.push(input);
        const url = new URL(input);
        if (url.pathname === "/api/dim-stores") {
          return new Response(JSON.stringify(dimStores), { status: 200 });
        }
        if (url.pathname === "/api/anomalies") return page(anomalies, url);
        if (url.pathname === "/api/store-metrics") return page(storeMetrics, url);
        return new Response("not found", { status: 404 });
      }),
    );

    const entries = await fetchStoresIndexData();

    const limits = requested
      .map((u) => new URL(u).searchParams.get("limit"))
      .filter((l): l is string => l !== null)
      .map(Number);
    expect(Math.max(...limits)).toBeLessThanOrEqual(API_MAX_LIMIT);

    const byStore = Object.fromEntries(entries.map((e) => [e.storeId, e.exceptionCount]));
    expect(byStore).toEqual({ 1: 150, 2: 100 });
  });
});

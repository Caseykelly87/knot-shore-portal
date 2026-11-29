import { describe, it, expect, afterEach, vi } from "vitest";

vi.mock("@/lib/get-base-url", () => ({
  getBaseUrl: vi.fn(() => "http://portal.test"),
}));

import { fetchDepartmentData } from "@/lib/department-data";
import { wasFallbackUsed } from "@/lib/data-source-state";

/**
 * Every online fetcher reads store names through the shared
 * fetchDimStores, so a fixture fallback on /api/dim-stores reaches the
 * mode indicator from the department drilldown as it does from the
 * other pages.
 */
describe("fetchDepartmentData in online mode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("records a fixture fallback reported on the dim-stores response", async () => {
    vi.stubEnv("API_MODE", "online");
    const row = {
      date: "2025-01-01",
      store_id: 1,
      department_id: 3,
      net_sales: 100,
      transactions: 5,
      units_sold: 9,
      gross_margin_pct: 0.3,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = new URL(input);
        if (url.pathname === "/api/dim-stores") {
          return new Response(
            JSON.stringify([{ store_id: 1, store_name: "Knot Shore - Kirkwood", trade_area_profile: "suburban-family" }]),
            { status: 200, headers: { "X-Data-Source": "fallback" } },
          );
        }
        return new Response(JSON.stringify({ total: 1, limit: 200, offset: 0, items: [row] }), {
          status: 200,
        });
      }),
    );

    expect(wasFallbackUsed()).toBe(false);
    const data = await fetchDepartmentData(3);
    expect(data.totalSales).toBe(100);
    expect(wasFallbackUsed()).toBe(true);
  });

  it("fails on an error status from dim-stores instead of rendering without store names", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) =>
        new URL(input).pathname === "/api/dim-stores"
          ? new Response("{}", { status: 502 })
          : new Response(JSON.stringify({ total: 0, limit: 200, offset: 0, items: [] }), { status: 200 }),
      ),
    );
    await expect(fetchDepartmentData(3)).rejects.toThrow("dim-stores fetch failed: status 502");
  });
});

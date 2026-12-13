import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as storeMetricsGET } from "@/app/api/store-metrics/route";
import { GET as departmentMetricsGET } from "@/app/api/department-metrics/route";
import { GET as dashboardSummaryGET } from "@/app/api/dashboard-summary/route";
import { GET as anomaliesGET } from "@/app/api/anomalies/route";

/**
 * Offline mode, like the outage path: the bundled copy answers only a
 * request it holds every row of. The row fixtures for store and
 * department metrics hold the last 28 days of the frozen window, so a
 * range that reaches before them has rows the copy lacks; that is
 * "unknown", a 503 with the copy's dates, never an empty or short 200.
 */

type Handler = (req: NextRequest) => Promise<Response>;

async function offline(handler: Handler, url: string) {
  vi.stubEnv("API_MODE", "offline");
  const res = await handler(new NextRequest(`http://localhost${url}`));
  return { res, body: (await res.json()) as Record<string, unknown> };
}

afterEach(() => vi.unstubAllEnvs());

describe.each([
  ["store-metrics", storeMetricsGET, "/api/store-metrics"],
  ["department-metrics", departmentMetricsGET, "/api/department-metrics"],
] as const)("offline %s", (_name, handler, path) => {
  it.each([
    ["a range wholly before the copy", "?start_date=2024-01-01&end_date=2024-01-31"],
    ["a range that starts before the copy", "?start_date=2025-11-01&end_date=2025-12-31"],
    ["no start date", "?end_date=2025-12-31"],
  ])("answers 503 with the copy's dates for %s", async (_case, query) => {
    const { res, body } = await offline(handler, `${path}${query}`);
    expect(res.status).toBe(503);
    expect(body).toEqual({
      detail: expect.stringContaining("2025-12-04 to 2025-12-31"),
      reason: "not_in_offline_copy",
      data_through: "2025-12-31",
    });
    expect(res.headers.get("X-Fixture-Window")).toBe("2025-12-04/2025-12-31");
  });

  it("answers a range inside the copy from it", async () => {
    const { res, body } = await offline(handler, `${path}?start_date=2025-12-04&limit=1`);
    expect(res.status).toBe(200);
    expect(body.served_from).toBe("fixture");
  });

  it("still answers a malformed query as the caller's error", async () => {
    const { res } = await offline(handler, `${path}?limit=500`);
    expect(res.status).toBe(422);
  });
});

describe("offline routes whose copy is complete or fixed", () => {
  it("answers the dashboard summary only for its own range", async () => {
    expect((await offline(dashboardSummaryGET, "/api/dashboard-summary?start_date=2025-01-01&end_date=2025-12-31")).res.status).toBe(200);
    expect((await offline(dashboardSummaryGET, "/api/dashboard-summary?start_date=2025-06-01&end_date=2025-06-30")).res.status).toBe(503);
  });

  it("answers anomalies for any range of the frozen window, the oldest included", async () => {
    const { res, body } = await offline(anomaliesGET, "/api/anomalies?start_date=2024-01-01&end_date=2024-03-31");
    expect(res.status).toBe(200);
    expect(body.total).toBe(184);
  });
});

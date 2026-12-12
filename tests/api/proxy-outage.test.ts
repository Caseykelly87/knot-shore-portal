import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as anomaliesGET } from "@/app/api/anomalies/route";
import { GET as dashboardSummaryGET } from "@/app/api/dashboard-summary/route";
import { GET as departmentMetricsGET } from "@/app/api/department-metrics/route";
import { GET as dimStoresGET } from "@/app/api/dim-stores/route";
import { GET as detectionQualityGET } from "@/app/api/insights/detection-quality/route";
import { GET as storeMetricsGET } from "@/app/api/store-metrics/route";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";

/**
 * The /api/* proxies during an outage. A bundled copy may stand in for
 * the API only for a request it holds every row of; for any other
 * request the honest answer is "unknown", a 503, never an empty 200.
 * An outage the API reports itself (503) is passed on as it is.
 */

type Handler = (req: NextRequest) => Promise<Response>;

function online() {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", "http://upstream.test");
}

function unreachable() {
  online();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
}

async function get(handler: Handler, url: string) {
  const res = await handler(new NextRequest(`http://localhost${url}`));
  return { res, body: (await res.json()) as Record<string, unknown> };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("an outage the API reports", () => {
  it("passes the API's 503, its body and its Retry-After on", async () => {
    online();
    const body = { detail: "The database is not serving.", reason: "unreachable", data_through: "2025-12-31" };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(body), {
          status: 503,
          headers: { "content-type": "application/json", "retry-after": "17" },
        }),
      ),
    );
    const { res, body: got } = await get(storeMetricsGET, "/api/store-metrics?start_date=2026-12-01&end_date=2026-12-07");
    expect(res.status).toBe(503);
    expect(got).toEqual(body);
    expect(res.headers.get("retry-after")).toBe("17");
    expect(res.headers.get("X-Data-Source")).toBeNull();
  });

  it("keeps a 503 whose body is not JSON a 503", async () => {
    online();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Service Unavailable", { status: 503 })));
    const { res, body } = await get(anomaliesGET, "/api/anomalies?end_date=2025-12-31");
    expect(res.status).toBe(503);
    expect(body.detail).toEqual(expect.any(String));
  });
});

describe("an unreachable API and a range the bundled copy does not hold", () => {
  it.each([
    ["store-metrics after the copy", storeMetricsGET, "/api/store-metrics?start_date=2026-12-01&end_date=2026-12-07", "2025-12-31"],
    ["store-metrics with no end date", storeMetricsGET, "/api/store-metrics?start_date=2025-12-10", "2025-12-31"],
    ["store-metrics before the trimmed copy", storeMetricsGET, "/api/store-metrics?start_date=2025-06-01&end_date=2025-06-30", "2025-12-31"],
    ["department-metrics with no dates", departmentMetricsGET, "/api/department-metrics", "2025-12-31"],
    ["anomalies with no end date", anomaliesGET, "/api/anomalies?store_id=3", "2025-12-31"],
    ["anomalies after the copy", anomaliesGET, "/api/anomalies?start_date=2026-01-01&end_date=2026-01-31", "2025-12-31"],
    ["a dashboard summary for another range", dashboardSummaryGET, "/api/dashboard-summary?start_date=2026-01-01&end_date=2026-12-07", "2025-12-31"],
    ["the store list, which grows after the copy", dimStoresGET, "/api/dim-stores", "2025-12-31"],
  ] as const)("answers 503 for %s, not the copy", async (_name, handler, url, through) => {
    unreachable();
    const { res, body } = await get(handler, url);
    expect(res.status).toBe(503);
    expect(body).toEqual({
      detail: expect.stringContaining(through),
      reason: "upstream_unreachable",
      data_through: through,
    });
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(res.headers.get("X-Data-Source")).toBeNull();
  });
});

describe("an unreachable API and a range the bundled copy holds", () => {
  it.each([
    ["anomalies in 2024", anomaliesGET, "/api/anomalies?start_date=2024-01-01&end_date=2024-03-31"],
    ["store-metrics inside the trimmed copy", storeMetricsGET, "/api/store-metrics?start_date=2025-12-10&end_date=2025-12-31"],
    ["department-metrics inside the trimmed copy", departmentMetricsGET, "/api/department-metrics?start_date=2025-12-04&end_date=2025-12-04"],
    ["the dashboard summary of the copy's own range", dashboardSummaryGET, "/api/dashboard-summary?start_date=2025-01-01&end_date=2025-12-31"],
  ] as const)("answers %s from the copy and says so in the body", async (_name, handler, url) => {
    unreachable();
    const { res, body } = await get(handler, url);
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Data-Source")).toBe("fallback");
    expect(body.served_from).toBe("fixture");
    expect(body.data_through).toBe("2025-12-31");
  });

  it("counts every 2024 flag in the copy, not zero", async () => {
    unreachable();
    const { body } = await get(anomaliesGET, "/api/anomalies?start_date=2024-01-01&end_date=2024-03-31");
    expect(body.total).toBe(184);
  });

  it("serves the fixed detection-quality report, which has no date range", async () => {
    unreachable();
    const { res, body } = await get(detectionQualityGET, "/api/insights/detection-quality");
    expect(res.status).toBe(200);
    expect(body).toEqual(loadDetectionQualityFixture());
  });
});

describe("an unreachable API and a malformed query", () => {
  it("answers the caller's error first, as the API does", async () => {
    unreachable();
    const { res } = await get(storeMetricsGET, "/api/store-metrics?limit=500");
    expect(res.status).toBe(422);
  });
});

import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as storeMetricsGET } from "@/app/api/store-metrics/route";
import { GET as departmentMetricsGET } from "@/app/api/department-metrics/route";
import { GET as anomaliesGET } from "@/app/api/anomalies/route";
import { GET as dimStoresGET } from "@/app/api/dim-stores/route";
import { loadDepartmentMetricsFixture, loadStoreMetricsFixture } from "@/lib/fixture-loader";
import {
  FIXTURE_WINDOW_HEADER,
  ROW_FIXTURE_WINDOW_DAYS,
  dateRange,
} from "@/lib/fixture-window";
import manifest from "@/fixtures/api-snapshots/manifest.json";

// The offline row routes whose full fixture would be large answer from a
// fixture trimmed to the last ROW_FIXTURE_WINDOW_DAYS days of the frozen
// window, and say so in X-Fixture-Window. The window's end is the frozen
// window's end (the snapshot manifest's data_window), its start is derived.

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Handler = (req: NextRequest) => Promise<Response>;

async function get(handler: Handler, query = "", mode: "offline" | "online" = "offline") {
  vi.stubEnv("API_MODE", mode);
  const res = await handler(new NextRequest(`http://localhost/api/x${query}`));
  return { res, body: await res.json() };
}

function daysBetween(start: string, end: string): number {
  return (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000 + 1;
}

const ROUTES = [
  { name: "store-metrics", GET: storeMetricsGET, rows: () => loadStoreMetricsFixture().items },
  {
    name: "department-metrics",
    GET: departmentMetricsGET,
    rows: () => loadDepartmentMetricsFixture().items,
  },
] as const;

describe.each(ROUTES)("offline $name", (route) => {
  it("covers the last days of the frozen window, every day of it", () => {
    const rows = route.rows();
    const range = dateRange(rows)!;
    expect(range.end).toBe(manifest.data_window.end);
    expect(daysBetween(range.start, range.end)).toBe(ROW_FIXTURE_WINDOW_DAYS);
    expect(new Set(rows.map((r) => r.date)).size).toBe(ROW_FIXTURE_WINDOW_DAYS);
  });

  it("states the window in X-Fixture-Window, derived from the rows", async () => {
    const range = dateRange(route.rows())!;
    const { res } = await get(route.GET, `?start_date=${range.start}`);
    expect(res.headers.get(FIXTURE_WINDOW_HEADER)).toBe(`${range.start}/${range.end}`);
  });

  it("reports a total that counts the trimmed rows, with the paging envelope unchanged", async () => {
    const rows = route.rows();
    const { body } = await get(route.GET, `?start_date=${dateRange(rows)!.start}&limit=7&offset=3`);
    expect(Object.keys(body)).toEqual(["total", "limit", "offset", "items", "served_from", "data_through"]);
    expect(body.served_from).toBe("fixture");
    expect(body.data_through).toBe(manifest.data_window.end);
    expect(body.total).toBe(rows.length);
    expect(body.limit).toBe(7);
    expect(body.offset).toBe(3);
    expect(body.items).toEqual(rows.slice(3, 10));
  });

  it("answers a range that starts before the window as unknown, not with the rows inside it", async () => {
    const { res } = await get(route.GET, `?start_date=2024-01-01&limit=200`);
    expect(res.status).toBe(503);
  });

  it("answers a range wholly before the window as unknown, not as an empty page", async () => {
    const { res, body } = await get(route.GET, "?start_date=2024-01-01&end_date=2024-01-31");
    expect(res.status).toBe(503);
    expect(body.reason).toBe("not_in_offline_copy");
    expect(res.headers.get(FIXTURE_WINDOW_HEADER)).not.toBeNull();
  });

  it("states the window on the online fallback, which answers from the same fixture", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    const range = dateRange(route.rows())!;
    const { res, body } = await get(route.GET, `?start_date=${range.start}&end_date=${range.end}&limit=2`, "online");
    expect(res.headers.get("X-Data-Source")).toBe("fallback");
    expect(res.headers.get(FIXTURE_WINDOW_HEADER)).toBe(`${range.start}/${range.end}`);
    expect(body.items).toEqual(route.rows().slice(0, 2));
  });

  it("does not claim a window on a live upstream answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ total: 0, limit: 50, offset: 0, items: [] }), {
          status: 200,
        }),
      ),
    );
    const { res } = await get(route.GET, "", "online");
    expect(res.headers.get(FIXTURE_WINDOW_HEADER)).toBeNull();
    expect(res.headers.get("X-Data-Source")).toBeNull();
  });
});

describe("routes whose fixture is not trimmed", () => {
  it("do not carry X-Fixture-Window", async () => {
    expect((await get(anomaliesGET)).res.headers.get(FIXTURE_WINDOW_HEADER)).toBeNull();
    expect((await get(dimStoresGET)).res.headers.get(FIXTURE_WINDOW_HEADER)).toBeNull();
  });
});

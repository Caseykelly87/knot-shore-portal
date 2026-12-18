import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

// A stand-in for Next's cache: unstable_cache keeps values per key with
// their tags, and revalidateTag drops every value carrying the tag.
const { store, revalidateTag, logged } = vi.hoisted(() => {
  const store = new Map<string, { value: unknown; tags: string[] }>();
  return {
    store,
    revalidateTag: vi.fn((tag: string) => {
      store.forEach((v, k) => {
        if (v.tags.includes(tag)) store.delete(k);
      });
    }),
    logged: [] as unknown[],
  };
});
vi.mock("next/cache", () => ({
  revalidateTag,
  unstable_cache:
    (cb: () => Promise<unknown>, keys: string[], options: { tags?: string[] } = {}) =>
    async () => {
      const key = JSON.stringify(keys);
      const hit = store.get(key);
      if (hit) return hit.value;
      const value = await cb();
      store.set(key, { value, tags: options.tags ?? [] });
      return value;
    },
}));
vi.mock("@/lib/logger", () => {
  const record = (...args: unknown[]) => {
    logged.push(args);
  };
  const log = { info: record, warn: record, error: record, debug: record };
  return { logger: log, getRequestLogger: () => log };
});

import { POST } from "@/app/api/revalidate/route";
import { DATA_CACHE_TAG } from "@/lib/upstream";
import { fetchDashboardData } from "@/lib/dashboard-data";
import { PAGES_TO_WARM } from "@/lib/warm-pages";
import manifest from "@/fixtures/api-snapshots/manifest.json";
import { API_BASE, dashboardSummary, sampleRoutes, stubApi } from "../support/summary-samples";

const SECRET = "s3cret-value-for-tests-only";

function request(auth?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (auth !== undefined) headers.authorization = auth;
  return new NextRequest("http://portal.test/api/revalidate", { method: "POST", headers });
}

function freshness(source: "database" | "fixture", over: Record<string, unknown> = {}) {
  return {
    source,
    reason: source === "database" ? null : "unreachable",
    data_through: "2026-12-01",
    last_run: null,
    stale: false,
    as_of: "2026-12-02T15:00:00+00:00",
    ...over,
  };
}

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
  vi.stubEnv("REVALIDATE_SECRET", SECRET);
  revalidateTag.mockClear();
  store.clear();
  logged.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/revalidate", () => {
  it("is disabled with a 503 when no secret is configured", async () => {
    vi.stubEnv("REVALIDATE_SECRET", "");
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(503);
    expect((await res.json()).detail).toMatch(/REVALIDATE_SECRET/);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ["no header", undefined],
    ["a wrong secret", "Bearer not-the-secret"],
    ["the secret without the Bearer scheme", SECRET],
    ["a longer value that starts with the secret", `Bearer ${SECRET}x`],
    ["an empty bearer", "Bearer "],
  ])("answers 401 to %s", async (_name, auth) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(request(auth));
    expect(res.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("revalidates the data tag when the API is serving its database, and requests nothing else", async () => {
    const fetchMock = vi.fn().mockResolvedValue(answer(freshness("database")));
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(request(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revalidated: true, tag: DATA_CACHE_TAG, data_through: "2026-12-01" });
    expect(revalidateTag).toHaveBeenCalledWith(DATA_CACHE_TAG, { expire: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE}/freshness`);
    expect(init.cache).toBe("no-store");
  });

  it("lets the next page render read fresh data from the API once it has returned", async () => {
    const routes = sampleRoutes();
    vi.stubGlobal("fetch", stubApi(routes).fetchMock);
    const before = await fetchDashboardData();
    expect(before.totalSales).toBe(1000.5);

    // A pipeline run lands new data; the cached result is still served.
    routes["/summary/dashboard"] = { ...dashboardSummary, totals: { ...dashboardSummary.totals, total_sales: 2000 } };
    routes["/freshness"] = freshness("database", { data_through: "2026-12-02" });
    expect((await fetchDashboardData()).totalSales).toBe(1000.5);

    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);

    expect((await fetchDashboardData()).totalSales).toBe(2000);
  });

  it("keeps the cached pages when the API cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ revalidated: false, reason: "upstream_unavailable" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("keeps the cached pages when the API answers with an error or a body that is not freshness", async () => {
    for (const r of [answer({}, 503), answer({ unexpected: true })]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(r));
      const res = await POST(request(`Bearer ${SECRET}`));
      expect(res.status).toBe(502);
    }
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("keeps the cached pages when the API has fallen back to its fixtures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(freshness("fixture"))));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ revalidated: false, reason: "upstream_serving_fixtures" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("waits while a pipeline run is still in progress", async () => {
    const running = freshness("database", {
      last_run: { run_id: 9, status: "running", started_at: "2026-12-02T11:00:00+00:00", finished_at: null },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(answer(running)));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ revalidated: false, reason: "run_in_progress" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("revalidates without asking the API in offline mode", async () => {
    vi.stubEnv("API_MODE", "offline");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(revalidateTag).toHaveBeenCalledWith(DATA_CACHE_TAG, { expire: 0 });
  });

  it("never puts the secret in a response or a log line", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => answer(freshness("database"))));
    const bodies = [
      await (await POST(request(`Bearer ${SECRET}`))).text(),
      await (await POST(request(`Bearer ${SECRET}-wrong`))).text(),
      await (await POST(request(undefined))).text(),
    ];
    for (const body of bodies) expect(body).not.toContain(SECRET);
    expect(logged.length).toBeGreaterThan(0);
    expect(JSON.stringify(logged)).not.toContain(SECRET);
  });
});

describe("pages the daily job must warm", () => {
  it("start with the five index and insight pages, in their original order", () => {
    expect(PAGES_TO_WARM.slice(0, 5)).toEqual(["/", "/stores", "/departments", "/exceptions", "/about/detection-quality"]);
  });

  it("then list every store and department drilldown", () => {
    expect(PAGES_TO_WARM.slice(5)).toEqual([
      ...manifest.store_ids.map((id) => `/stores/${id}`),
      ...manifest.department_ids.map((id) => `/departments/${id}`),
    ]);
  });
});

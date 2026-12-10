import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";

// Records what goes through unstable_cache; runs the callback each time.
const { cached } = vi.hoisted(() => ({ cached: [] as Array<{ keys: string[]; tags?: string[] }> }));
vi.mock("next/cache", () => ({
  unstable_cache:
    (cb: () => Promise<unknown>, keys: string[], options: { tags?: string[] }) =>
    async () => {
      cached.push({ keys, tags: options.tags });
      return cb();
    },
}));
import { fetchDashboardData } from "@/lib/dashboard-data";
import { fetchStoresIndexData } from "@/lib/stores-index-data";
import { fetchStoreData } from "@/lib/store-data";
import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import { fetchDepartmentData } from "@/lib/department-data";
import { fetchExceptionsPage } from "@/lib/exceptions-data-server";
import { fetchDetectionQualityPage } from "@/lib/detection-quality-data";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import { DATA_CACHE_TAG } from "@/lib/upstream";
import { PAGE_UPSTREAM_BUDGET_MS } from "@/lib/api-mode";
import { API_BASE, exceptionsSummary, sampleRoutes, stubApi } from "../support/summary-samples";
import { exceptionsApiPath } from "@/lib/exceptions-query";

/**
 * Every page render in online mode stays within 5 upstream requests and,
 * against an upstream that does not answer, within the page budget. The
 * loaders are what a page render runs, so counting their requests counts
 * the page's.
 */

const MAX_UPSTREAM_REQUESTS_PER_PAGE = 5;

const PAGES: Array<[string, () => Promise<unknown>, number]> = [
  ["dashboard", () => fetchDashboardData(), 1],
  ["stores index", () => fetchStoresIndexData(), 1],
  ["store drilldown", () => fetchStoreData(2), 2],
  ["departments index", () => fetchDepartmentsIndexData(), 2],
  ["department drilldown", () => fetchDepartmentData(3), 1],
  ["exceptions", () => fetchExceptionsPage({ page: 1 }), 2],
  ["exceptions, filtered", () => fetchExceptionsPage({ page: 1, severity: "critical" }), 2],
  ["detection quality", () => fetchDetectionQualityPage(), 2],
];

function routes(): Record<string, unknown> {
  return {
    ...sampleRoutes(),
    [exceptionsApiPath({ page: 1, severity: "critical" })]: exceptionsSummary,
    "/insights/detection-quality": loadDetectionQualityFixture(),
  };
}

beforeEach(() => {
  cached.length = 0;
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each(PAGES)("%s page loader", (_name, load, expected) => {
  it(`makes at most ${MAX_UPSTREAM_REQUESTS_PER_PAGE} upstream requests, all cached under the data tag`, async () => {
    const api = stubApi(routes());
    vi.stubGlobal("fetch", api.fetchMock);

    await load();

    expect(api.calls.length).toBeLessThanOrEqual(MAX_UPSTREAM_REQUESTS_PER_PAGE);
    expect(api.calls.length).toBe(expected);
    for (const call of api.calls) {
      expect(call.url.startsWith(`${API_BASE}/`)).toBe(true);
      expect(call.url).not.toContain("/api/");
      // The query is part of the key: each filtered view is its own entry.
      const { pathname, search } = new URL(call.url);
      expect(cached.some((c) => c.keys.includes(pathname + search) && c.tags?.includes(DATA_CACHE_TAG))).toBe(true);
    }
  });

  it("stops waiting on an upstream that does not answer within the page budget", async () => {
    vi.useFakeTimers();
    const hang = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    vi.stubGlobal("fetch", hang);

    let settled = false;
    const pending = load().finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(PAGE_UPSTREAM_BUDGET_MS);
    await pending;

    expect(settled).toBe(true);
    expect(hang.mock.calls.length).toBeLessThanOrEqual(MAX_UPSTREAM_REQUESTS_PER_PAGE);
  });

  it("keeps to the request limit and the budget against a busy database", async () => {
    vi.useFakeTimers();
    const busy = vi.fn(
      async () =>
        new Response(JSON.stringify({ detail: "The database is busy. Retry shortly." }), {
          status: 503,
          headers: { "Retry-After": "5" },
        }),
    );
    vi.stubGlobal("fetch", busy);

    let settled = false;
    const pending = load().finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(PAGE_UPSTREAM_BUDGET_MS);
    await pending;

    expect(settled).toBe(true);
    expect(busy.mock.calls.length).toBeLessThanOrEqual(MAX_UPSTREAM_REQUESTS_PER_PAGE);
  });
});

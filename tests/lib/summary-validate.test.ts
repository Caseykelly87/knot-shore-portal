import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";

const { cacheStore } = vi.hoisted(() => ({ cacheStore: new Map<string, unknown>() }));
vi.mock("next/cache", () => ({
  unstable_cache: (cb: () => Promise<unknown>, keys: string[]) => async () => {
    const key = JSON.stringify(keys);
    if (cacheStore.has(key)) return cacheStore.get(key);
    const value = await cb();
    cacheStore.set(key, value);
    return value;
  },
}));

import { fetchDashboardData } from "@/lib/dashboard-data";
import { fetchStoreData } from "@/lib/store-data";
import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import { fetchDetectionQualityPage } from "@/lib/detection-quality-data";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import {
  API_BASE,
  dashboardSummary,
  departmentsSummary,
  sampleRoutes,
  storeSummary,
  stubApi,
} from "../support/summary-samples";

beforeEach(() => {
  cacheStore.clear();
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Serves `first` for the path once, then the sample answer. */
function apiWithFirstAnswer(path: string, first: unknown) {
  const api = stubApi({ ...sampleRoutes(), "/insights/detection-quality": loadDetectionQualityFixture() });
  let served = false;
  return async (input: string, init?: RequestInit) => {
    if (!served && new URL(input).pathname === path) {
      served = true;
      return new Response(JSON.stringify(first), { status: 200 });
    }
    return api.fetchMock(input, init);
  };
}

describe("a 200 whose body has the wrong shape", () => {
  it.each([
    ["dashboard without totals", "/summary/dashboard", { ...dashboardSummary, totals: undefined }, () => fetchDashboardData()],
    ["dashboard without its trend", "/summary/dashboard", { ...dashboardSummary, daily_trend: null }, () => fetchDashboardData()],
    ["store summary without departments", "/summary/stores/2", { ...storeSummary, departments: "x" }, () => fetchStoreData(2)],
    ["departments without the list", "/summary/departments", { ...departmentsSummary, departments: undefined }, () => fetchDepartmentsIndexData()],
    ["store dimension that is not a list", "/dim-stores", { stores: [] }, () => fetchStoreData(2)],
    ["detection report without its contract", "/insights/detection-quality", { total_flags: 1 }, () => fetchDetectionQualityPage()],
    [
      "detection report without its floor checks",
      "/insights/detection-quality",
      (() => {
        const { floor_checks: _checks, ...rest } = loadDetectionQualityFixture();
        return rest;
      })(),
      () => fetchDetectionQualityPage(),
    ],
    ["freshness with an unknown source", "/freshness", { source: "somewhere" }, () => fetchDetectionQualityPage()],
  ])("%s is a fallback once and is not kept", async (_name, path, body, load) => {
    vi.stubGlobal("fetch", apiWithFirstAnswer(path, body));

    const first = (await load()) as { freshness: { source: string } };
    expect(first.freshness.source).toBe("portal-fixture");

    const second = (await load()) as { freshness: { source: string } };
    expect(second.freshness.source).toBe("database");
  });
});

describe("an answer the API served from its own fixtures", () => {
  it("is shown once on a drilldown and not kept for later renders", async () => {
    const fixtureFreshness = { ...storeSummary.freshness, source: "fixture", reason: "unreachable", last_run: null };
    vi.stubGlobal("fetch", apiWithFirstAnswer("/summary/stores/2", { ...storeSummary, freshness: fixtureFreshness }));

    const first = await fetchStoreData(2);
    expect(first.freshness.source).toBe("api-fixture");

    const second = await fetchStoreData(2);
    expect(second.freshness.source).toBe("database");
  });
});

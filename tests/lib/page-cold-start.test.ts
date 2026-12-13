import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { fetchDashboardData } from "@/lib/dashboard-data";
import { fetchStoresIndexData } from "@/lib/stores-index-data";
import { fetchStoreData } from "@/lib/store-data";
import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import { fetchDepartmentData } from "@/lib/department-data";
import { fetchExceptionsPage } from "@/lib/exceptions-data-server";
import { fetchDetectionQualityPage } from "@/lib/detection-quality-data";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import { getPageRequestTimeoutMs, PAGE_UPSTREAM_BUDGET_MS } from "@/lib/api-mode";
import type { PageFreshness } from "@/lib/data-source-state";
import { API_BASE, sampleRoutes, stubApi } from "../support/summary-samples";

/**
 * The API on Cloud Run scales to zero and its Neon database suspends
 * when idle, so the first request after an idle spell waits for both to
 * start. The render that sends it is the one that wakes them. It must
 * wait long enough to get the live answer, or it builds the page from
 * the portal's fixtures and the next retry, five minutes later against
 * an API that has gone idle again, does the same.
 */

/** How long the stub API takes to answer its first request. */
const COLD_START_MS = 12_000;

const PAGES: Array<[string, () => Promise<{ freshness: PageFreshness }>]> = [
  ["dashboard", () => fetchDashboardData()],
  ["stores index", () => fetchStoresIndexData()],
  ["store drilldown", () => fetchStoreData(2)],
  ["departments index", () => fetchDepartmentsIndexData()],
  ["department drilldown", () => fetchDepartmentData(3)],
  ["exceptions", () => fetchExceptionsPage({ page: 1 })],
  ["detection quality", () => fetchDetectionQualityPage()],
];

/** The stub API, answering its first request only after COLD_START_MS. */
function coldApi() {
  const api = stubApi({ ...sampleRoutes(), "/insights/detection-quality": loadDetectionQualityFixture() });
  let started: Promise<void> | null = null;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    started ??= new Promise((resolve) => setTimeout(resolve, COLD_START_MS));
    await new Promise<void>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      void started!.then(resolve);
    });
    return api.fetchMock(url, init);
  });
  return fetchMock;
}

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("a page rendered against an API starting from zero", () => {
  it("allows one request longer than the cold start", () => {
    expect(getPageRequestTimeoutMs()).toBeGreaterThan(COLD_START_MS);
    expect(PAGE_UPSTREAM_BUDGET_MS).toBeGreaterThan(COLD_START_MS);
  });

  it.each(PAGES)("%s is built from the database, not the fixtures", async (_name, load) => {
    vi.stubGlobal("fetch", coldApi());

    const pending = load();
    await vi.advanceTimersByTimeAsync(COLD_START_MS);
    const data = await pending;

    expect(data.freshness.source).toBe("database");
  });

  it("still falls back to the fixtures when the API does not answer within the budget", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      ),
    );

    const pending = fetchDashboardData();
    await vi.advanceTimersByTimeAsync(PAGE_UPSTREAM_BUDGET_MS);
    const data = await pending;

    expect(data.freshness.source).toBe("portal-fixture");
    expect(data.freshness.portalReason).toBe("upstream_failed");
  });
});

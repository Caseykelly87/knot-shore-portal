import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as anomaliesGET } from "@/app/api/anomalies/route";
import { GET as dashboardSummaryGET } from "@/app/api/dashboard-summary/route";
import { GET as departmentMetricsGET } from "@/app/api/department-metrics/route";
import { GET as dimStoresGET } from "@/app/api/dim-stores/route";
import { GET as healthGET } from "@/app/api/health/route";
import { GET as detectionQualityGET } from "@/app/api/insights/detection-quality/route";
import { GET as storeMetricsGET } from "@/app/api/store-metrics/route";

import {
  loadAnomaliesFixture,
  loadDashboardSummaryFixture,
  loadDepartmentMetricsFixture,
  loadDetectionQualityFixture,
  loadDimStoresFixture,
  loadHealthFixture,
  loadStoreMetricsFixture,
} from "@/lib/fixture-loader";
import { registry } from "@/lib/metrics";

/**
 * Parameterized coverage for the seven /api/* GET handlers built from
 * makeProxyRoute, exercising the four canonical behaviors per route:
 * offline serves the fixture, online success proxies the upstream,
 * online failure either falls back to the fixture with X-Data-Source:
 * fallback (the six data routes) or returns the structured 503 body
 * (the health route's onUpstreamFailure override), and x-request-id
 * is propagated to the response. A separate suite confirms the
 * portal_requests_total counter increments on each call.
 *
 * Mode and globalThis.fetch are mutated through vi.stubEnv /
 * vi.stubGlobal and reverted in afterEach. The handlers are imported
 * statically once at module evaluation so the heavy fixture graph
 * loads at collection time rather than per-test.
 */

interface RouteCase {
  name: string;
  GET: (req: NextRequest) => Promise<Response>;
  path: string;
  upstreamUrlMatch: string;
  loadFixture: () => unknown;
  hasFallback: boolean;
  // During an outage the fixture stands in only for a range it holds.
  fallbackQuery?: string;
  // Offline, the paginated routes answer the first default page, as the API does.
  paginated?: boolean;
  fallbackBodyOverride?: { status: number; bodyMatch: (body: unknown) => void };
}

const ROUTES: RouteCase[] = [
  {
    name: "anomalies",
    paginated: true,
    GET: anomaliesGET,
    path: "/api/anomalies",
    upstreamUrlMatch: "/anomalies",
    loadFixture: loadAnomaliesFixture,
    hasFallback: true,
    fallbackQuery: "?end_date=2025-12-31",
  },
  {
    name: "dashboard-summary",
    GET: dashboardSummaryGET,
    path: "/api/dashboard-summary",
    upstreamUrlMatch: "/dashboard-summary",
    loadFixture: loadDashboardSummaryFixture,
    hasFallback: true,
    fallbackQuery: "?start_date=2025-01-01&end_date=2025-12-31",
  },
  {
    name: "department-metrics",
    paginated: true,
    GET: departmentMetricsGET,
    path: "/api/department-metrics",
    upstreamUrlMatch: "/department-metrics",
    loadFixture: loadDepartmentMetricsFixture,
    hasFallback: true,
    fallbackQuery: "?start_date=2025-12-04&end_date=2025-12-31",
  },
  {
    name: "dim-stores",
    GET: dimStoresGET,
    path: "/api/dim-stores",
    upstreamUrlMatch: "/dim-stores",
    loadFixture: loadDimStoresFixture,
    hasFallback: false,
    fallbackBodyOverride: {
      status: 503,
      bodyMatch: (body) => {
        expect(body).toMatchObject({ reason: "upstream_unreachable", data_through: "2025-12-31" });
      },
    },
  },
  {
    name: "store-metrics",
    paginated: true,
    GET: storeMetricsGET,
    path: "/api/store-metrics",
    upstreamUrlMatch: "/store-metrics",
    loadFixture: loadStoreMetricsFixture,
    hasFallback: true,
    fallbackQuery: "?start_date=2025-12-04&end_date=2025-12-31",
  },
  {
    name: "insights/detection-quality",
    GET: detectionQualityGET,
    path: "/api/insights/detection-quality",
    upstreamUrlMatch: "/insights/detection-quality",
    loadFixture: loadDetectionQualityFixture,
    hasFallback: true,
  },
  {
    name: "health",
    GET: healthGET,
    path: "/api/health",
    upstreamUrlMatch: "/health",
    loadFixture: loadHealthFixture,
    hasFallback: false,
    fallbackBodyOverride: {
      status: 503,
      bodyMatch: (body) => {
        const b = body as Record<string, unknown>;
        expect(b.status).toBe("upstream_unreachable");
        expect(b.version).toBe("unknown");
        expect(b.grocery_pipeline).toEqual({ status: "unavailable" });
        expect(b.macro_pipeline).toEqual({ status: "unavailable" });
      },
    },
  },
];

describe("proxy route handlers (parameterized)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe.each(ROUTES)("$name", (route) => {
    it("serves the bundled fixture when API_MODE is offline", async () => {
      vi.stubEnv("API_MODE", "offline");
      const req = new NextRequest(`http://localhost${route.path}${route.fallbackQuery ?? ""}`);
      const res = await route.GET(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      if (route.paginated) {
        const fixture = route.loadFixture() as { total: number; items: unknown[] };
        expect(data).toEqual({
          total: fixture.total,
          limit: 50,
          offset: 0,
          items: fixture.items.slice(0, 50),
          served_from: "fixture",
          data_through: "2025-12-31",
        });
      } else if (route.fallbackQuery) {
        expect(data).toEqual({ ...(route.loadFixture() as object), served_from: "fixture", data_through: "2025-12-31" });
      } else {
        expect(data).toEqual(route.loadFixture());
      }
      expect(res.headers.get("X-Data-Source")).toBeNull();
    });

    it("proxies the upstream response when API_MODE is online and upstream succeeds", async () => {
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test");
      const upstreamBody = { proxied: true, route: route.name };
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify(upstreamBody), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const req = new NextRequest(`http://localhost${route.path}`);
      const res = await route.GET(req);
      const data = await res.json();

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(fetchMock.mock.calls[0][0]).toContain(
        `http://upstream.test${route.upstreamUrlMatch}`,
      );
      expect(res.status).toBe(200);
      expect(data).toEqual(upstreamBody);
      expect(res.headers.get("X-Data-Source")).toBeNull();
    });

    if (route.hasFallback) {
      it("falls back to the fixture with X-Data-Source: fallback when upstream is unreachable", async () => {
        vi.stubEnv("API_MODE", "online");
        vi.stubEnv("API_BASE_URL", "http://upstream.test");
        const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
        vi.stubGlobal("fetch", fetchMock);

        const url = `http://localhost${route.path}${route.fallbackQuery ?? ""}`;
        const res = await route.GET(new NextRequest(url));
        const data = await res.json();

        expect(fetchMock).toHaveBeenCalledOnce();
        expect(res.status).toBe(200);
        expect(res.headers.get("X-Data-Source")).toBe("fallback");
        // The fallback answers the query as offline mode would.
        vi.stubEnv("API_MODE", "offline");
        const offline = await route.GET(new NextRequest(url));
        expect(data).toEqual(await offline.json());
      });
    } else {
      it("returns a 503 with a structured body when the upstream is unreachable", async () => {
        vi.stubEnv("API_MODE", "online");
        vi.stubEnv("API_BASE_URL", "http://upstream.test");
        const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
        vi.stubGlobal("fetch", fetchMock);

        const req = new NextRequest(`http://localhost${route.path}`);
        const res = await route.GET(req);
        const data = await res.json();

        expect(fetchMock).toHaveBeenCalledOnce();
        expect(res.status).toBe(route.fallbackBodyOverride!.status);
        // The override body is operational signal, not fixture data,
        // so the X-Data-Source: fallback header is not set.
        expect(res.headers.get("X-Data-Source")).toBeNull();
        route.fallbackBodyOverride!.bodyMatch(data);
      });
    }

    it("propagates a well-formed incoming x-request-id to the response", async () => {
      vi.stubEnv("API_MODE", "offline");
      const incoming = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
      const req = new NextRequest(`http://localhost${route.path}`, {
        headers: { "x-request-id": incoming },
      });
      const res = await route.GET(req);

      expect(res.headers.get("x-request-id")).toBe(incoming);
    });

    it("replaces a malformed x-request-id instead of echoing it", async () => {
      // The header is attacker-controlled input; anything that isn't a
      // canonical UUID must be swapped for a fresh one, never reflected
      // back or logged. Mirrors the upstream API's middleware rule.
      vi.stubEnv("API_MODE", "offline");
      const incoming = "not-a-uuid-<script>alert(1)</script>";
      const req = new NextRequest(`http://localhost${route.path}`, {
        headers: { "x-request-id": incoming },
      });
      const res = await route.GET(req);

      const echoed = res.headers.get("x-request-id");
      expect(echoed).not.toBe(incoming);
      expect(echoed).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("mints an x-request-id when the incoming request has none", async () => {
      vi.stubEnv("API_MODE", "offline");
      const req = new NextRequest(`http://localhost${route.path}`);
      const res = await route.GET(req);

      const minted = res.headers.get("x-request-id");
      expect(minted).toBeTruthy();
      expect(minted).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  describe("upstream timeout", () => {
    it("aborts a hanging upstream call and serves the fixture as a fallback", async () => {
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test");
      vi.stubEnv("API_TIMEOUT_MS", "20");
      // A fetch that never answers on its own; it only settles when the
      // signal the route passes is aborted.
      vi.stubGlobal(
        "fetch",
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
              init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
            }),
        ),
      );
      const res = await anomaliesGET(new NextRequest("http://localhost/api/anomalies?end_date=2025-12-31"));

      expect(res.status).toBe(200);
      expect(res.headers.get("X-Data-Source")).toBe("fallback");
      expect((await res.json()).items).toEqual(loadAnomaliesFixture().items.slice(0, 50));
    });
  });

  describe("upstream base URL", () => {
    it("calls the upstream path once when API_BASE_URL ends in a slash", async () => {
      // A base URL pasted with a trailing slash must not turn every proxied
      // path into "//store-metrics", which the API answers with a 404.
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test/");
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ proxied: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const res = await storeMetricsGET(
        new NextRequest("http://localhost/api/store-metrics?limit=5"),
      );

      expect(fetchMock.mock.calls[0][0]).toBe("http://upstream.test/store-metrics?limit=5");
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Data-Source")).toBeNull();
    });
  });

  describe("upstream client errors", () => {
    it("passes a 400 for an inverted date range through instead of falling back", async () => {
      // The API answers 400 when start_date is after end_date. That is
      // the caller's error, not an outage, so the portal must relay it
      // rather than serve the fixture as if the upstream were down.
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test");
      const detail = { detail: "start_date must be on or before end_date." };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify(detail), {
            status: 400,
            headers: { "content-type": "application/json" },
          }),
        ),
      );
      const req = new NextRequest(
        "http://localhost/api/store-metrics?start_date=2025-02-01&end_date=2025-01-01",
      );
      const res = await storeMetricsGET(req);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual(detail);
      expect(res.headers.get("X-Data-Source")).toBeNull();
    });
  });

  describe("metrics counter", () => {
    it("increments portal_requests_total for the route on each call", async () => {
      vi.stubEnv("API_MODE", "offline");
      // Snapshot the counter for /api/anomalies in offline mode, hit the
      // route, and confirm the labeled count increased by one. The metrics
      // singleton is shared across tests, so the assertion is on delta
      // rather than absolute value.
      const before = await readCounter(
        registry,
        "portal_requests_total",
        { route: "/api/anomalies", mode: "offline", status_code: "200" },
      );

      const req = new NextRequest("http://localhost/api/anomalies");
      await anomaliesGET(req);

      const after = await readCounter(
        registry,
        "portal_requests_total",
        { route: "/api/anomalies", mode: "offline", status_code: "200" },
      );

      expect(after - before).toBe(1);
    });
  });
});

async function readCounter(
  registry: import("prom-client").Registry,
  name: string,
  labels: Record<string, string>,
): Promise<number> {
  const metric = await registry.getSingleMetric(name)?.get();
  if (!metric) return 0;
  // prom-client's get() returns { values: [{value, labels}, ...] }
  // for counters. Find the matching label set or return 0.
  const match = metric.values.find((v) =>
    Object.entries(labels).every(([k, val]) => (v.labels as Record<string, string>)[k] === val),
  );
  return match?.value ?? 0;
}

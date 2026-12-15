import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET, dynamic } from "@/app/api/metrics/route";
import { registry, portalRequestsTotal, portalUpstreamUnreachableTotal } from "@/lib/metrics";

/**
 * /api/metrics is scraped by Prometheus. The route answers only a
 * request that carries `Authorization: Bearer $METRICS_TOKEN`, and 404
 * otherwise, including when METRICS_TOKEN is unset. For an authorized
 * scrape to be useful, the body is rebuilt on every request, so
 * increments made by other routes after the build show up, and every
 * route shares one registry even though Next bundles each route
 * separately.
 */

const TOKEN = "test-metrics-token";

function request(authorization?: string): NextRequest {
  const headers = authorization ? { authorization } : undefined;
  return new NextRequest("http://localhost/api/metrics", { headers });
}

function scrape() {
  return GET(request(`Bearer ${TOKEN}`));
}

beforeEach(() => {
  registry.resetMetrics();
  vi.stubEnv("METRICS_TOKEN", TOKEN);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/metrics access", () => {
  it("answers 404 without an Authorization header", async () => {
    const res = await GET(request());
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("portal_requests_total");
  });

  it("answers 404 for a wrong token", async () => {
    const res = await GET(request("Bearer not-the-token"));
    expect(res.status).toBe(404);
  });

  it("answers 404 for the right token without the Bearer scheme", async () => {
    const res = await GET(request(TOKEN));
    expect(res.status).toBe(404);
  });

  it("answers 404 to every request while METRICS_TOKEN is unset", async () => {
    vi.stubEnv("METRICS_TOKEN", "");
    expect((await GET(request("Bearer "))).status).toBe(404);
    expect((await GET(request(`Bearer ${TOKEN}`))).status).toBe(404);
  });

  it("answers 200 for the right token", async () => {
    const res = await scrape();
    expect(res.status).toBe(200);
  });
});

describe("GET /api/metrics", () => {
  it("answers 200 in the registry's exposition format", async () => {
    const res = await scrape();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe(registry.contentType);
    expect(res.headers.get("content-type")).toContain("text/plain");
  });

  it("is evaluated on every request, not prerendered at build time", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("lists the portal's metrics and the default process metrics", async () => {
    const body = await (await scrape()).text();
    for (const name of [
      "portal_requests_total",
      "portal_request_duration_seconds",
      "portal_upstream_unreachable_total",
      "process_cpu_user_seconds_total",
    ]) {
      expect(body).toContain(`# TYPE ${name} `);
    }
  });

  it("reflects counters incremented between two scrapes", async () => {
    const labels = { route: "/api/store-metrics", mode: "online", status_code: "200" };
    const before = await (await scrape()).text();
    expect(before).not.toContain("portal_requests_total{");

    portalRequestsTotal.labels(labels).inc();
    portalRequestsTotal.labels(labels).inc();
    portalUpstreamUnreachableTotal.inc();

    const after = await (await scrape()).text();
    expect(after).toContain(
      'portal_requests_total{route="/api/store-metrics",mode="online",status_code="200"} 2',
    );
    expect(after).toMatch(/^portal_upstream_unreachable_total 1$/m);
  });

  it("serves the same registry to a second copy of the metrics module", async () => {
    // Next bundles each route with its own copy of lib/metrics. The copy
    // must find the registry already on globalThis, so another route's
    // increments are visible here.
    vi.resetModules();
    const other = await import("@/lib/metrics");
    expect(other.registry).toBe(registry);

    other.portalRequestsTotal
      .labels({ route: "/api/health", mode: "offline", status_code: "200" })
      .inc();
    const body = await (await scrape()).text();
    expect(body).toContain(
      'portal_requests_total{route="/api/health",mode="offline",status_code="200"} 1',
    );
  });
});

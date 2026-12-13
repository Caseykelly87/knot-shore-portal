/**
 * Shared factory for the portal's /api/* GET handlers.
 *
 * Each /api/* route does the same work: read x-request-id (or mint one),
 * read API_MODE, log route_started, branch on mode, serve the fixture
 * in offline mode (the paginated routes apply the request's limit,
 * offset and filters to it) or proxy the upstream in online mode (status,
 * body and a 503's Retry-After passed on; when the upstream is unreachable,
 * that same offline answer with X-Data-Source: fallback if the fixture holds
 * every row asked for, else a 503 naming the fixture's last date), set
 * x-request-id on the response, increment the two prom-client metrics, and
 * log route_completed.
 *
 * makeProxyRoute returns a GET handler that does exactly that. Each
 * route file becomes a single call to this factory with its path,
 * upstream path, and fixture loader.
 *
 * The /api/health route doesn't degrade to the bundled fixture when
 * the upstream is unreachable; health is operational signal, not data
 * that should be silently substituted. Routes that need the alternative
 * pass `onUpstreamFailure` to override the default fallback body and
 * status; the X-Data-Source: fallback header is suppressed in that case
 * because the overridden body isn't fixture content.
 */

import { NextRequest, NextResponse } from "next/server";
import { getApiMode, getUpstreamBaseUrl, getUpstreamTimeoutMs } from "@/lib/api-mode";
import { getRequestLogger } from "@/lib/logger";
import {
  OUTAGE_RETRY_AFTER_SECONDS,
  coversRequest,
  offlineUnavailableBody,
  unavailableBody,
  type FixtureCoverage,
} from "@/lib/fallback-coverage";
import {
  portalRequestsTotal,
  portalRequestDurationSeconds,
  portalUpstreamUnreachableTotal,
} from "@/lib/metrics";

export interface ProxyRouteConfig<T> {
  path: string;
  upstreamPath: string;
  loadFixture: () => T;
  onUpstreamFailure?: { body: unknown; status: number };
  // Applied to a successful upstream body before it is returned. Used by
  // /api/health to drop fields that describe the upstream host.
  transformUpstream?: (body: unknown) => unknown;
  // Answer from the fixture using the request's query string instead of
  // returning the fixture whole: in offline mode, and as the online
  // fallback. Used by the paginated routes so both honour limit, offset
  // and the filters.
  offlineResponse?: (params: URLSearchParams) => { status: number; body: unknown };
  // Headers describing the fixture, set whenever the answer comes from it
  // (offline mode and the online fallback), never on an upstream answer.
  // Used by the routes whose fixture covers only part of the data window.
  fixtureHeaders?: () => Record<string, string>;
  // The dates the fixture holds. When set, an object answer from the
  // fixture carries served_from "fixture" and data_through, and the
  // online fallback answers only a request the fixture holds every row
  // of; any other request gets a 503 naming the fixture's last date
  // (lib/fallback-coverage.ts). Unset: the fixture is not dated (a fixed
  // report) and is always a valid fallback.
  coverage?: () => FixtureCoverage;
}

// Canonical UUID format (8-4-4-4-12 lowercase hex). Incoming
// X-Request-ID headers are accepted only when they match; anything else
// is replaced with a fresh UUID and never echoed or logged, since the
// header is attacker-controlled input. Mirrors the upstream API's
// request-correlation middleware, which applies the same rule.
const REQUEST_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function validateRequestId(value: string | null): string {
  if (value !== null && value.length <= 36 && REQUEST_ID_RE.test(value)) {
    return value;
  }
  return crypto.randomUUID();
}

export function makeProxyRoute<T>(
  config: ProxyRouteConfig<T>,
): (req: NextRequest) => Promise<NextResponse> {
  const {
    path,
    upstreamPath,
    loadFixture,
    onUpstreamFailure,
    transformUpstream,
    offlineResponse,
    fixtureHeaders,
    coverage,
  } = config;

  const setFixtureHeaders = (response: NextResponse) => {
    if (!fixtureHeaders) return;
    for (const [name, value] of Object.entries(fixtureHeaders())) {
      response.headers.set(name, value);
    }
  };

  const fixtureAnswer = (params: URLSearchParams): NextResponse => {
    const answer = offlineResponse ? offlineResponse(params) : { status: 200, body: loadFixture() };
    let body = answer.body;
    if (coverage && answer.status === 200 && body && typeof body === "object" && !Array.isArray(body)) {
      body = { ...body, served_from: "fixture", data_through: coverage().end };
    }
    const response = NextResponse.json(body, { status: answer.status });
    setFixtureHeaders(response);
    return response;
  };

  return async function GET(req: NextRequest): Promise<NextResponse> {
    const requestId = validateRequestId(req.headers.get("x-request-id"));
    const log = getRequestLogger(requestId);

    const mode = getApiMode();
    const start = Date.now();
    log.info({ event: "route_started", path, mode }, "route started");

    let response: NextResponse;
    if (mode === "offline") {
      const params = req.nextUrl.searchParams;
      if (
        coverage &&
        !coversRequest(coverage(), params, "offline") &&
        (!offlineResponse || offlineResponse(params).status === 200)
      ) {
        // The copy lacks some of the rows asked for: unknown, not zero.
        response = NextResponse.json(offlineUnavailableBody(coverage()), { status: 503 });
        setFixtureHeaders(response);
      } else {
        response = fixtureAnswer(params);
      }
    } else {
      const upstream = `${getUpstreamBaseUrl()}${upstreamPath}${req.nextUrl.search}`;
      try {
        // The upstream API does not emit useful ETags or Cache-Control headers, and the
        // default Next.js fetch cache would mask canonical regenerations behind stale
        // payloads. Bypass it entirely.
        // A hanging upstream would otherwise hold the request until the
        // platform's own function timeout; abort it and fall back instead.
        const res = await fetch(upstream, {
          cache: "no-store",
          signal: AbortSignal.timeout(getUpstreamTimeoutMs()),
          headers: { "x-request-id": requestId },
        });
        let data: unknown;
        try {
          data = await res.json();
        } catch (parseError) {
          // An error status with a body that is not JSON (a proxy's or the
          // platform's own page) is still the API's answer: keep the status.
          if (res.ok) throw parseError;
          data = { detail: `The API answered ${res.status}.` };
        }
        const body = transformUpstream ? transformUpstream(data) : data;
        response = NextResponse.json(body, { status: res.status });
        const retryAfter = res.headers.get("retry-after");
        if (res.status === 503 && retryAfter !== null) response.headers.set("Retry-After", retryAfter);
      } catch (err) {
        log.error(
          {
            event: "upstream_unreachable",
            path,
            error: err instanceof Error ? err.message : String(err),
          },
          "upstream unreachable",
        );
        portalUpstreamUnreachableTotal.inc();
        if (onUpstreamFailure) {
          response = NextResponse.json(onUpstreamFailure.body, {
            status: onUpstreamFailure.status,
          });
        } else if (
          coverage &&
          !coversRequest(coverage(), req.nextUrl.searchParams) &&
          // A malformed query is still the caller's error (422 or 400), as at the API.
          (!offlineResponse || offlineResponse(req.nextUrl.searchParams).status === 200)
        ) {
          // The copy does not hold every row asked for: its rows would read
          // as zeros, so the answer is that nothing is known now.
          response = NextResponse.json(unavailableBody(coverage()), {
            status: 503,
            headers: { "Retry-After": String(OUTAGE_RETRY_AFTER_SECONDS) },
          });
        } else {
          // Answer the request as offline mode would, so a caller that
          // asked for one page of one store does not get the whole fixture.
          response = fixtureAnswer(req.nextUrl.searchParams);
          response.headers.set("X-Data-Source", "fallback");
        }
      }
    }

    response.headers.set("x-request-id", requestId);
    const durationMs = Date.now() - start;
    portalRequestsTotal
      .labels({
        route: path,
        mode,
        status_code: String(response.status),
      })
      .inc();
    portalRequestDurationSeconds
      .labels({ route: path, mode })
      .observe(durationMs / 1000);
    log.info(
      {
        event: "route_completed",
        path,
        mode,
        status_code: response.status,
        duration_ms: durationMs,
      },
      "route completed",
    );
    return response;
  };
}

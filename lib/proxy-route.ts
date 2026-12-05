/**
 * Shared factory for the portal's /api/* GET handlers.
 *
 * Each /api/* route does the same work: read x-request-id (or mint one),
 * read API_MODE, log route_started, branch on mode, serve the fixture
 * in offline mode (the paginated routes apply the request's limit,
 * offset and filters to it) or proxy the upstream in online mode (falling back
 * to that same offline answer and setting X-Data-Source: fallback when the
 * upstream is unreachable), set x-request-id on the response, increment the two
 * prom-client metrics, and log route_completed.
 *
 * makeProxyRoute returns a GET handler that does exactly that. Each
 * route file becomes a single call to this factory with its path,
 * upstream path, and fixture loader.
 *
 * The /api/health route doesn't degrade to the bundled fixture when
 * the upstream is unreachable — health is operational signal, not data
 * that should be silently substituted. Routes that need the alternative
 * pass `onUpstreamFailure` to override the default fallback body and
 * status; the X-Data-Source: fallback header is suppressed in that case
 * because the overridden body isn't fixture content.
 */

import { NextRequest, NextResponse } from "next/server";
import { getApiMode, getUpstreamBaseUrl, getUpstreamTimeoutMs } from "@/lib/api-mode";
import { getRequestLogger } from "@/lib/logger";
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
  } = config;

  const setFixtureHeaders = (response: NextResponse) => {
    if (!fixtureHeaders) return;
    for (const [name, value] of Object.entries(fixtureHeaders())) {
      response.headers.set(name, value);
    }
  };

  return async function GET(req: NextRequest): Promise<NextResponse> {
    const requestId = validateRequestId(req.headers.get("x-request-id"));
    const log = getRequestLogger(requestId);

    const mode = getApiMode();
    const start = Date.now();
    log.info({ event: "route_started", path, mode }, "route started");

    let response: NextResponse;
    if (mode === "offline") {
      if (offlineResponse) {
        const answer = offlineResponse(req.nextUrl.searchParams);
        response = NextResponse.json(answer.body, { status: answer.status });
      } else {
        response = NextResponse.json(loadFixture());
      }
      setFixtureHeaders(response);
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
        const data: unknown = await res.json();
        const body = transformUpstream ? transformUpstream(data) : data;
        response = NextResponse.json(body, { status: res.status });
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
        } else {
          // Answer the request as offline mode would, so a caller that
          // asked for one page of one store does not get the whole fixture.
          if (offlineResponse) {
            const answer = offlineResponse(req.nextUrl.searchParams);
            response = NextResponse.json(answer.body, { status: answer.status });
          } else {
            response = NextResponse.json(loadFixture());
          }
          response.headers.set("X-Data-Source", "fallback");
          setFixtureHeaders(response);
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

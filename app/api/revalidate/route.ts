/**
 * POST /api/revalidate: clears the shared data tag so every page built
 * from the API is rendered again on its next request.
 *
 * Meant to be called by the daily pipeline job once its run has
 * finished, with the secret as a bearer token:
 *
 *   curl -X POST -H "Authorization: Bearer $REVALIDATE_SECRET" "$PORTAL_URL/api/revalidate"
 *
 * - Without REVALIDATE_SECRET configured the route is disabled (503).
 * - A missing or wrong token is 401. The comparison hashes both values
 *   and compares the digests in constant time, so neither the content
 *   nor the length of the secret leaks through timing.
 * - In online mode the route first asks the API's /freshness. If the
 *   API cannot be reached, answers with an error, or is serving its own
 *   fixtures instead of its database, the tag is left alone (502 or
 *   409) and the cached pages keep being served: Next drops a page as
 *   soon as its tag is revalidated, so revalidating into an outage
 *   would replace good pages with fallback ones. While the latest
 *   pipeline run is still "running" it also answers 409, because pages
 *   rendered then would cache a half-loaded day until the next call. The
 *   same request also wakes an API that has scaled to zero before pages
 *   are rendered.
 *
 * The route does not render pages itself. After a 200 the caller must
 * request each data page and check that its HTML says
 * data-source="database" with the expected data-through date, retrying
 * briefly; that renders them while the API is awake and catches a page
 * that fell back. The caller takes the drilldown ids from the API's
 * /summary/stores and /summary/departments at that moment, not from
 * PAGES_TO_WARM, so a store that opened after the build is included
 * (README, "Warming, required").
 *
 * Neither the secret nor the Authorization header is logged or echoed.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { getApiMode } from "@/lib/api-mode";
import { logger } from "@/lib/logger";
import { DATA_CACHE_TAG, upstreamUrl } from "@/lib/upstream";
import type { ApiFreshness } from "@/lib/data-source-state";

export const dynamic = "force-dynamic";
// The freshness check may wait on an API that is starting from zero.
export const maxDuration = 30;

const FRESHNESS_TIMEOUT_MS = 15_000;

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function isAuthorized(header: string | null, secret: string): boolean {
  const match = header?.match(/^Bearer (.+)$/);
  if (!match) return false;
  return timingSafeEqual(digest(match[1]), digest(secret));
}

async function readUpstreamFreshness(): Promise<ApiFreshness | null> {
  try {
    const res = await fetch(upstreamUrl("/freshness"), {
      cache: "no-store",
      signal: AbortSignal.timeout(FRESHNESS_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<ApiFreshness> | null;
    return body && typeof body.source === "string" ? (body as ApiFreshness) : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) {
    logger.warn({ event: "revalidate", outcome: "disabled" }, "revalidation is disabled");
    return NextResponse.json(
      { detail: "Revalidation is disabled: REVALIDATE_SECRET is not set." },
      { status: 503 },
    );
  }
  if (!isAuthorized(req.headers.get("authorization"), secret)) {
    logger.warn({ event: "revalidate", outcome: "unauthorized" }, "revalidation refused");
    return NextResponse.json(
      { detail: "Unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  let dataThrough: string | null = null;
  if (getApiMode() === "online") {
    const freshness = await readUpstreamFreshness();
    if (freshness === null) {
      logger.warn({ event: "revalidate", outcome: "upstream_unavailable" }, "cached pages kept");
      return NextResponse.json(
        { revalidated: false, reason: "upstream_unavailable" },
        { status: 502 },
      );
    }
    if (freshness.source !== "database") {
      logger.warn({ event: "revalidate", outcome: "upstream_serving_fixtures" }, "cached pages kept");
      return NextResponse.json(
        { revalidated: false, reason: "upstream_serving_fixtures" },
        { status: 409 },
      );
    }
    if (freshness.last_run?.status === "running") {
      logger.info({ event: "revalidate", outcome: "run_in_progress" }, "cached pages kept");
      return NextResponse.json(
        { revalidated: false, reason: "run_in_progress" },
        { status: 409 },
      );
    }
    dataThrough = freshness.data_through;
  }

  revalidateTag(DATA_CACHE_TAG);
  logger.info(
    { event: "revalidate", outcome: "revalidated", tag: DATA_CACHE_TAG, data_through: dataThrough },
    "data tag revalidated",
  );
  return NextResponse.json(
    getApiMode() === "online"
      ? { revalidated: true, tag: DATA_CACHE_TAG, data_through: dataThrough }
      : { revalidated: true, tag: DATA_CACHE_TAG, mode: "offline" },
  );
}

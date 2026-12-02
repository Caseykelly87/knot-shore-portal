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
 * After clearing the tag, the route renders the five prerendered data
 * pages itself, while the API is known to be up, by requesting them from
 * PORTAL_URL (or the request's own origin). It reads the source and
 * data-through date each page states and answers 200 only if every page
 * was rendered from the database with the API's data-through date;
 * otherwise 502 with reason pages_not_from_database. The response lists
 * every page either way. The page list and the timeouts are fixed, so a
 * caller cannot make the route request anything else.
 *
 * Neither the secret nor the Authorization header is logged or echoed.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { staticGenerationAsyncStorage } from "next/dist/client/components/static-generation-async-storage.external";
import { getApiMode } from "@/lib/api-mode";
import { logger } from "@/lib/logger";
import { DATA_CACHE_TAG, upstreamUrl } from "@/lib/upstream";
import type { ApiFreshness } from "@/lib/data-source-state";

export const dynamic = "force-dynamic";
// The freshness check may wait on an API that is starting from zero.
export const maxDuration = 30;

const FRESHNESS_TIMEOUT_MS = 15_000;
const WARM_TIMEOUT_MS = 10_000;

/** The prerendered pages built from API data, rendered after a revalidation. */
const WARM_PAGES = [
  "/",
  "/stores",
  "/departments",
  "/exceptions",
  "/about/detection-quality",
] as const;

interface WarmedPage {
  path: string;
  status: number | null;
  source: string | null;
  data_through: string | null;
}

/**
 * Clears the tag before the pages are rendered. revalidateTag only
 * records the tag, and Next 14.2 applies it after the route handler has
 * returned: pages rendered from inside the handler would still be the
 * cached ones, and the late invalidation would then discard the pages
 * just rendered. So the tag is cleared through the incremental cache's
 * own revalidateTag, the call Next makes at the end of the request, and
 * revalidateTag is used only where that cache is not available.
 */
async function clearDataTagNow(): Promise<void> {
  const store = staticGenerationAsyncStorage.getStore() as
    | { incrementalCache?: { revalidateTag?: (tags: string | string[]) => Promise<void> } }
    | undefined;
  const clear = store?.incrementalCache?.revalidateTag;
  if (clear) {
    await clear.call(store!.incrementalCache, [DATA_CACHE_TAG]);
  } else {
    revalidateTag(DATA_CACHE_TAG);
  }
}

function warmBase(req: NextRequest): string {
  const configured = process.env.PORTAL_URL?.trim();
  return (configured ? configured : req.nextUrl.origin).replace(/\/+$/, "");
}

async function warmPage(base: string, path: string): Promise<WarmedPage> {
  try {
    const res = await fetch(`${base}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(WARM_TIMEOUT_MS),
    });
    const html = await res.text();
    return {
      path,
      status: res.status,
      source: /data-source="([a-z-]+)"/.exec(html)?.[1] ?? null,
      data_through: /data-through="([0-9-]*)"/.exec(html)?.[1] || null,
    };
  } catch {
    return { path, status: null, source: null, data_through: null };
  }
}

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

  await clearDataTagNow();
  if (getApiMode() !== "online") {
    logger.info({ event: "revalidate", outcome: "revalidated", tag: DATA_CACHE_TAG }, "data tag revalidated");
    return NextResponse.json({ revalidated: true, tag: DATA_CACHE_TAG, mode: "offline" });
  }

  const base = warmBase(req);
  const pages = await Promise.all(WARM_PAGES.map((path) => warmPage(base, path)));
  const allFromDatabase = pages.every(
    (p) => p.status === 200 && p.source === "database" && p.data_through === dataThrough,
  );
  logger.info(
    {
      event: "revalidate",
      outcome: allFromDatabase ? "revalidated" : "pages_not_from_database",
      tag: DATA_CACHE_TAG,
      data_through: dataThrough,
      pages: pages.map((p) => `${p.path} ${p.status ?? "error"} ${p.source ?? "none"} ${p.data_through ?? "none"}`),
    },
    "data tag revalidated and pages rendered",
  );
  if (!allFromDatabase) {
    return NextResponse.json(
      {
        revalidated: true,
        reason: "pages_not_from_database",
        tag: DATA_CACHE_TAG,
        data_through: dataThrough,
        pages,
      },
      { status: 502 },
    );
  }
  return NextResponse.json({ revalidated: true, tag: DATA_CACHE_TAG, data_through: dataThrough, pages });
}

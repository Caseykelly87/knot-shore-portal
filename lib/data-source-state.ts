/**
 * Per-request observed-data-source state for the portal.
 *
 * The /api/* route handlers set `X-Data-Source: fallback` on responses
 * where online mode degraded to the bundled fixture (upstream
 * unreachable). Server-side fetchers record that observation here, and
 * the ModeIndicator reads it to show "Live Data (Fallback)". See the order
 * caveat below: in the root layout the footer reads the flag before a
 * page's fetches return, so on data pages it still shows "Live Data".
 *
 * React's `cache()` creates a per-request memoized function — within a
 * single server-side request, every call to the cached factory returns
 * the same object. Server-side data fetchers call `markFallbackUsed()`
 * when they observe the header; the ModeIndicator reads
 * `wasFallbackUsed()` when it renders. Both share the same per-request
 * object because both go through the same cached factory.
 *
 * The React 18 test build doesn't expose `cache`. Next.js's bundled
 * React canary does. We grab `cache` off React with an optional access
 * so production gets the real per-request scoping and tests get a
 * single-process memo that resets between tests via `vi.resetModules()`.
 *
 * Order caveat: the root layout renders the footer in the same server
 * pass as the page, and the page's fetches have not returned by then. The
 * indicator therefore reads the flag before any fetcher has set it, and
 * shows "Live Data" even when the page is on fixtures. The flag is only
 * visible to code that runs after a fetch has settled. The operations
 * page lists this as a known limit.
 */

import * as React from "react";
import { UpstreamError } from "@/lib/upstream";

export type DataSourceKind = "database" | "api-fixture" | "portal-fixture";

export type PortalFixtureReason = "offline" | "upstream_failed";

export interface PageFreshness {
  source: DataSourceKind;
  /** Latest business date in the data the page was built from. */
  dataThrough: string | null;
  /** The API's own stale flag: data more than two days behind. */
  stale: boolean;
  /** Set only for "portal-fixture": why the portal used its fixtures. */
  portalReason: PortalFixtureReason | null;
}

/** The freshness block every /summary/* response carries. */
export interface ApiFreshness {
  source: "database" | "fixture";
  reason: string | null;
  data_through: string | null;
  last_run: {
    run_id: number;
    status: string;
    started_at: string;
    finished_at: string | null;
  } | null;
  stale: boolean;
  as_of: string;
}

/**
 * Reads the API's freshness block. A missing or unrecognised block means
 * the API is not the version the portal was built against, which is an
 * upstream failure, not something to render around.
 */
export function freshnessFromApi(block: unknown): PageFreshness {
  if (!block || typeof block !== "object") {
    throw new UpstreamError("upstream response has no freshness block");
  }
  const b = block as Partial<ApiFreshness>;
  if (b.source !== "database" && b.source !== "fixture") {
    throw new UpstreamError("upstream freshness block has an unknown source");
  }
  return {
    source: b.source === "database" ? "database" : "api-fixture",
    dataThrough: typeof b.data_through === "string" ? b.data_through : null,
    stale: b.source === "database" && b.stale === true,
    portalReason: null,
  };
}

export function portalFixtureFreshness(
  reason: PortalFixtureReason,
  dataThrough: string | null,
): PageFreshness {
  return { source: "portal-fixture", dataThrough, stale: false, portalReason: reason };
}

export const SOURCE_LABELS: Record<DataSourceKind, string> = {
  database: "Live database",
  "api-fixture": "API fixtures",
  "portal-fixture": "Portal fixtures",
};


type CacheFn = <T extends (...args: never[]) => unknown>(fn: T) => T;

const reactCache = (React as unknown as { cache?: CacheFn }).cache;

const cache: CacheFn =
  reactCache ??
  (<T extends (...args: never[]) => unknown>(fn: T): T => {
    let resolved = false;
    let value: unknown;
    return ((...args: Parameters<T>) => {
      if (!resolved) {
        value = fn(...args);
        resolved = true;
      }
      return value;
    }) as T;
  });

interface DataSourceFlags {
  fallbackUsed: boolean;
}

const getFlags = cache((): DataSourceFlags => ({ fallbackUsed: false }));

export function markFallbackUsed(): void {
  getFlags().fallbackUsed = true;
}

export function wasFallbackUsed(): boolean {
  return getFlags().fallbackUsed;
}

export function trackResponse(res: Response): void {
  if (res.headers.get("X-Data-Source") === "fallback") {
    markFallbackUsed();
  }
}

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

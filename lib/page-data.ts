/**
 * The one place a page loader chooses its data source.
 *
 * Offline mode runs the loader's fixture path. Online mode runs its
 * upstream path with a fresh time budget; if that fails for any reason
 * other than "this entity does not exist", the page is built from the
 * portal's fixtures instead, says so in its freshness, and is marked to
 * be rendered again after FALLBACK_RETRY_SECONDS rather than staying
 * cached until the next revalidation.
 *
 * Next 14.2 drops a page from its cache when one of its tags is
 * revalidated and renders the next request for it in the foreground, so
 * there is no older copy left to serve when that render fails. A page
 * that was not revalidated keeps its cached copy: its data comes from
 * the data cache and never reaches the upstream.
 */

import { unstable_cache } from "next/cache";
import { FALLBACK_RETRY_SECONDS, getApiMode } from "@/lib/api-mode";
import { NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { portalFixtureFreshness, type PageFreshness, type PortalFixtureReason } from "@/lib/data-source-state";
import { createUpstreamBudget, type UpstreamBudget } from "@/lib/upstream";

export interface PageLoaders<T> {
  online: (budget: UpstreamBudget) => Promise<T>;
  offline: (freshness: PageFreshness) => Promise<T>;
}

let fixtureDataThrough: Promise<string | null> | null = null;

/** Latest date in the bundled store metrics: what the fixtures cover. */
export function getFixtureDataThrough(): Promise<string | null> {
  fixtureDataThrough ??= import("@/fixtures/store-metrics.json").then((mod) => {
    const items = (mod.default as unknown as { items: Array<{ date: string }> }).items;
    let max: string | null = null;
    for (const item of items) if (max === null || item.date > max) max = item.date;
    return max;
  });
  return fixtureDataThrough;
}

async function fixtureFreshness(reason: PortalFixtureReason): Promise<PageFreshness> {
  return portalFixtureFreshness(reason, await getFixtureDataThrough());
}

/**
 * Lowers the lifetime of the page being rendered to
 * FALLBACK_RETRY_SECONDS. unstable_cache with a revalidate time does
 * that for the page that calls it; the cached value itself is unused.
 * Outside a Next render (tests, scripts) there is no page to mark.
 */
export async function requestFallbackRetry(): Promise<void> {
  try {
    await unstable_cache(async () => true, ["portal-fixture-fallback"], {
      revalidate: FALLBACK_RETRY_SECONDS,
    })();
  } catch {
    // No render in progress.
  }
}

export async function loadPageData<T>(page: string, loaders: PageLoaders<T>): Promise<T> {
  if (getApiMode() === "offline") {
    return loaders.offline(await fixtureFreshness("offline"));
  }
  try {
    return await loaders.online(createUpstreamBudget());
  } catch (err) {
    if (err instanceof NotFoundError) throw err;
    logger.warn(
      {
        event: "page_upstream_fallback",
        page,
        error: err instanceof Error ? err.message : String(err),
      },
      "page built from portal fixtures",
    );
    await requestFallbackRetry();
    return loaders.offline(await fixtureFreshness("upstream_failed"));
  }
}

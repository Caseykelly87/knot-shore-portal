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
 * The revalidate route expires the data tag at once ({ expire: 0 }), so
 * Next drops a page from its cache when one of its tags is revalidated
 * and renders the next request for it in the foreground, so
 * there is no older copy left to serve when that render fails. A page
 * that was not revalidated keeps its cached copy: its data comes from
 * the data cache and never reaches the upstream.
 *
 * A page built from the fixtures is dated by the end of the API
 * snapshots' data window (lib/api-snapshots.ts).
 */

import { getApiMode } from "@/lib/api-mode";
import { SNAPSHOT_DATA_THROUGH } from "@/lib/api-snapshots";
import { NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { portalFixtureFreshness, type PageFreshness, type PortalFixtureReason } from "@/lib/data-source-state";
import { createUpstreamBudget, shortenPageLifetime, type UpstreamBudget } from "@/lib/upstream";

export interface PageLoaders<T> {
  online: (budget: UpstreamBudget) => Promise<T>;
  offline: (freshness: PageFreshness) => Promise<T>;
}

function fixtureFreshness(reason: PortalFixtureReason): PageFreshness {
  return portalFixtureFreshness(reason, SNAPSHOT_DATA_THROUGH);
}

export async function loadPageData<T>(page: string, loaders: PageLoaders<T>): Promise<T> {
  if (getApiMode() === "offline") {
    return loaders.offline(fixtureFreshness("offline"));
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
    await shortenPageLifetime();
    return loaders.offline(fixtureFreshness("upstream_failed"));
  }
}

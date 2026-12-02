/**
 * Where a data page's numbers came from, carried with the page's own
 * data so the page can say so.
 *
 * Each loader returns a PageFreshness next to its view model, and the
 * page renders it with DataFreshness. The statement is therefore made
 * after the data has been read, by the code that read it: a page built
 * from the portal's fixtures because the upstream failed says so on that
 * page. The footer only shows the configured mode, because the root
 * layout renders before a page's data has been read.
 *
 * Three sources:
 * - "database": the API answered from its database (online mode).
 * - "api-fixture": the API answered from its bundled fixtures, because
 *   its database is not configured, unreachable or empty (online mode).
 * - "portal-fixture": the portal's own bundled fixtures, either because
 *   it runs offline or because the upstream failed during this render.
 */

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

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

import type { ApiFreshness, ServedFrom } from "@/lib/api-types";
import { UpstreamError } from "@/lib/upstream";

export type DataSourceKind = "database" | "api-fixture" | "portal-fixture";

export type PortalFixtureReason = "offline" | "upstream_failed";

export interface PageFreshness {
  source: DataSourceKind;
  /** Latest business date in the data the page was built from. */
  dataThrough: string | null;
  /**
   * Data more than two days behind today's date in America/Chicago,
   * judged when the page is rendered (or the API said so).
   */
  stale: boolean;
  /** Set only for "portal-fixture": why the portal used its fixtures. */
  portalReason: PortalFixtureReason | null;
  /**
   * Which part of the API answered a summary: its mart, its landing
   * tables or its bundled files. For operations checks only, never shown;
   * absent when the API did not say (an older release) or the page was
   * built from the portal's fixtures.
   */
  servedFrom?: ServedFrom;
}

/** The freshness block every /summary/* response carries. */
export type { ApiFreshness } from "@/lib/api-types";

/** Days of delay after which data counts as stale, as in the API. */
export const STALE_AFTER_DAYS = 2;

/** Today's calendar date in America/Chicago, the pipeline's business day. */
export function chicagoToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function daysBetween(fromIso: string, toIso: string): number {
  const utc = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(toIso) - utc(fromIso)) / 86_400_000);
}

/**
 * Reads the API's freshness block. A missing or unrecognised block means
 * the API is not the version the portal was built against, which is an
 * upstream failure, not something to render around.
 *
 * Staleness is computed here, at render time, from data_through and
 * today's Chicago date: a page cached for hours or days must still show
 * the badge once its data falls behind. The API's own flag is kept as
 * well. The API's files are not judged by their age (a demo API has no
 * database), but they are stale when the API says so: its database is
 * configured and not serving.
 */
export function freshnessFromApi(block: unknown, today: string = chicagoToday()): PageFreshness {
  if (!block || typeof block !== "object") {
    throw new UpstreamError("upstream response has no freshness block");
  }
  const b = block as Partial<ApiFreshness>;
  if (b.source !== "database" && b.source !== "fixture") {
    throw new UpstreamError("upstream freshness block has an unknown source");
  }
  const dataThrough = typeof b.data_through === "string" ? b.data_through : null;
  const behind = dataThrough !== null && daysBetween(dataThrough, today) > STALE_AFTER_DAYS;
  return {
    source: b.source === "database" ? "database" : "api-fixture",
    dataThrough,
    stale: b.stale === true || (b.source === "database" && behind),
    portalReason: null,
  };
}

const SERVED_FROM: readonly ServedFrom[] = ["mart", "landing", "fixture"];

/**
 * The page freshness of a /summary/* answer: its freshness block, read
 * by freshnessFromApi, and its served_from when the API sent a value the
 * portal knows. served_from is optional, so an answer without it is
 * still valid.
 */
export function summaryFreshness(
  summary: { freshness: unknown; served_from?: unknown },
  today: string = chicagoToday(),
): PageFreshness {
  const freshness = freshnessFromApi(summary.freshness, today);
  const servedFrom = SERVED_FROM.find((value) => value === summary.served_from);
  return servedFrom ? { ...freshness, servedFrom } : freshness;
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

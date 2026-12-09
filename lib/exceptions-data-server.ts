/**
 * Server-only fetcher for the /exceptions page.
 *
 * The API's /summary/exceptions returns every flag with its store name
 * in one response (the newest 1000 when there are more, with the full
 * count and truncated: true; an answer without the truncated field is
 * read as complete). shapeExceptionsSummary() maps it, online from the
 * API (cached) and offline from its snapshot, through
 * shapeExceptionsData; filtering then happens client-side.
 *
 * Split from lib/exceptions-data.ts so client components can import
 * shapeExceptionsData, applyFilters, and the type definitions without
 * pulling in server-only modules.
 */

import {
  shapeExceptionsData,
  type ExceptionsData,
  type AnomaliesEnvelope,
  type DimStoreRaw,
} from "@/lib/exceptions-data";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateExceptionsSummary } from "@/lib/summary-validate";
import { summaryFreshness, type PageFreshness } from "@/lib/data-source-state";
import { loadExceptionsSnapshot } from "@/lib/api-snapshots";
import type { ExceptionsSummaryPayload, SummaryBody } from "@/lib/api-types";

export interface ExceptionsPageData extends ExceptionsData {
  /** Flags in the data; more than rows.length when truncated. */
  totalFlags: number;
  /** True when the API returned only the newest flags. */
  truncated: boolean;
  /** Stores with at least one flag, over every flag, not only the rows returned. */
  storeCount: number;
  /** Store rows in the window (every store from the day it opened), as the API counts them; null when it does not say. */
  storeDays: number | null;
  /** First and last date among the flags. */
  windowStart: string | null;
  windowEnd: string | null;
  freshness: PageFreshness;
}

/** Maps the API's /summary/exceptions response, or its snapshot, onto the page's data. */
export function shapeExceptionsSummary(
  summary: SummaryBody<ExceptionsSummaryPayload>,
): Omit<ExceptionsPageData, "freshness"> {
  const names = new Map<number, string>();
  // A flag for a store missing from the dimension has no name; the
  // shaper then shows it as "Store <id>".
  for (const item of summary.items) {
    if (item.store_name) names.set(item.store_id, item.store_name);
  }
  const dimStores: DimStoreRaw[] = Array.from(names, ([store_id, store_name]) => ({
    store_id,
    store_name,
  }));
  const envelope: AnomaliesEnvelope = {
    total: summary.total,
    limit: summary.items.length,
    offset: 0,
    items: summary.items,
  };
  const shaped = shapeExceptionsData(envelope, dimStores);
  return {
    ...shaped,
    totalFlags: summary.total,
    truncated: summary.truncated === true,
    storeCount: Array.isArray(summary.store_ids) ? summary.store_ids.length : shaped.uniqueStores.length,
    storeDays: typeof summary.store_days === "number" ? summary.store_days : null,
    windowStart: summary.window?.start ?? null,
    windowEnd: summary.window?.end ?? null,
  };
}

export async function fetchExceptionsData(): Promise<ExceptionsPageData> {
  return loadPageData("exceptions", {
    online: async (budget) => {
      const summary = await fetchUpstreamJson<ExceptionsSummaryPayload>("/summary/exceptions", budget, {
        validate: validateExceptionsSummary,
      });
      return { ...shapeExceptionsSummary(summary), freshness: summaryFreshness(summary) };
    },
    offline: async (freshness) => ({
      ...shapeExceptionsSummary(await loadExceptionsSnapshot()),
      freshness,
    }),
  });
}

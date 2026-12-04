/**
 * Server-only fetcher for the /exceptions page.
 *
 * Offline, the bundled anomalies and dim_stores fixtures are imported
 * directly. Online, the API's /summary/exceptions returns every flag
 * with its store name in one cached response (the newest 1000 when
 * there are more, with the full count and truncated: true; an answer
 * without the truncated field is read as complete). Both are shaped by
 * shapeExceptionsData, and filtering then happens client-side.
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
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import type { ExceptionsSummaryPayload, SummaryBody } from "@/lib/api-types";

export interface ExceptionsPageData extends ExceptionsData {
  /** Flags in the data; more than rows.length when truncated. */
  totalFlags: number;
  /** True when the API returned only the newest flags. */
  truncated: boolean;
  /** Stores with at least one flag, over every flag, not only the rows returned. */
  storeCount: number;
  /** First and last date among the flags. */
  windowStart: string | null;
  windowEnd: string | null;
  freshness: PageFreshness;
}

function flagWindow(dates: string[]): { windowStart: string | null; windowEnd: string | null } {
  let windowStart: string | null = null;
  let windowEnd: string | null = null;
  for (const d of dates) {
    if (windowStart === null || d < windowStart) windowStart = d;
    if (windowEnd === null || d > windowEnd) windowEnd = d;
  }
  return { windowStart, windowEnd };
}

/** Maps the API's /summary/exceptions response onto the page's data. */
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
      return { ...shapeExceptionsSummary(summary), freshness: freshnessFromApi(summary.freshness) };
    },
    offline: async (freshness) => {
      const [anomaliesMod, dimStoresMod] = await Promise.all([
        import("@/fixtures/anomalies.json"),
        import("@/fixtures/dim-stores.json"),
      ]);
      const anomalies = anomaliesMod.default as unknown as AnomaliesEnvelope;
      const shaped = shapeExceptionsData(anomalies, dimStoresMod.default as unknown as DimStoreRaw[]);
      return {
        ...shaped,
        totalFlags: anomalies.items.length,
        truncated: false,
        storeCount: shaped.uniqueStores.length,
        ...flagWindow(anomalies.items.map((i) => i.date)),
        freshness,
      };
    },
  });
}

/**
 * Server-side stores index data fetcher and shaper for the /stores
 * listing page.
 *
 * fetchStoresIndexData() returns a per-store summary over the full
 * available window, matching the convention of the dashboard's KPI
 * aggregates. The API's /summary/stores computes the figures;
 * shapeStoresSummary() maps them, online from the API and offline from
 * its snapshot (lib/api-snapshots.ts).
 */

import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateStoresSummary } from "@/lib/summary-validate";
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import { loadStoresSnapshot } from "@/lib/api-snapshots";
import type { StoresSummaryPayload, SummaryBody } from "@/lib/api-types";

export interface StoresIndexEntry {
  storeId: number;
  storeName: string;
  tradeAreaProfile: string;
  totalSales: number;
  totalTransactions: number;
  exceptionCount: number;
  severityCounts: { info: number; warning: number; critical: number };
}

export interface StoresIndexResult {
  entries: StoresIndexEntry[];
  freshness: PageFreshness;
}

/** Maps the API's /summary/stores response, or its snapshot, onto the index entries. */
export function shapeStoresSummary(summary: SummaryBody<StoresSummaryPayload>): StoresIndexEntry[] {
  return summary.stores
    .map((s) => ({
      storeId: s.store_id,
      storeName: s.store_name,
      tradeAreaProfile: s.trade_area_profile,
      totalSales: s.total_sales,
      totalTransactions: s.total_transactions,
      exceptionCount: s.exception_count,
      severityCounts: { ...s.severity_counts },
    }))
    .sort((a, b) => a.storeId - b.storeId);
}

export async function fetchStoresIndexData(): Promise<StoresIndexResult> {
  return loadPageData("stores", {
    online: async (budget) => {
      const summary = await fetchUpstreamJson<StoresSummaryPayload>("/summary/stores", budget, {
        validate: validateStoresSummary,
      });
      return { entries: shapeStoresSummary(summary), freshness: freshnessFromApi(summary.freshness) };
    },
    offline: async (freshness) => ({
      entries: shapeStoresSummary(await loadStoresSnapshot()),
      freshness,
    }),
  });
}

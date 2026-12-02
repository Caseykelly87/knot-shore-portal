/**
 * Server-side stores index data fetcher and shaper for the /stores
 * listing page.
 *
 * fetchStoresIndexData() returns a per-store summary over the full
 * available window, matching the convention of the dashboard's KPI
 * aggregates. Offline, shapeStoresIndexData() computes it from the
 * store-metrics and anomalies fixtures; online, the API's
 * /summary/stores returns the same per-store figures in one response.
 */

import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateStoresSummary } from "@/lib/summary-validate";
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import type { StoresSummaryPayload } from "@/lib/summary-types";
import type { StoreMetricsRaw } from "@/lib/store-metrics-loader";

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

interface AnomalyItem {
  store_id: number;
  severity_level: string;
}

interface AnomaliesRaw {
  total: number;
  limit?: number;
  offset?: number;
  items: AnomalyItem[];
}

interface DimStoreRaw {
  store_id: number;
  store_name: string;
  trade_area_profile: string;
}

export function shapeStoresIndexData(
  dimStores: DimStoreRaw[],
  storeMetrics: StoreMetricsRaw,
  anomalies: AnomaliesRaw,
): StoresIndexEntry[] {
  const salesByStore = new Map<number, number>();
  const transactionsByStore = new Map<number, number>();
  for (const item of storeMetrics.items ?? []) {
    salesByStore.set(item.store_id, (salesByStore.get(item.store_id) ?? 0) + item.total_sales);
    transactionsByStore.set(
      item.store_id,
      (transactionsByStore.get(item.store_id) ?? 0) + item.transaction_count,
    );
  }

  const severityByStore = new Map<number, { info: number; warning: number; critical: number }>();
  for (const item of anomalies.items ?? []) {
    const bucket = severityByStore.get(item.store_id) ?? { info: 0, warning: 0, critical: 0 };
    if (item.severity_level === "info") bucket.info += 1;
    else if (item.severity_level === "warning") bucket.warning += 1;
    else if (item.severity_level === "critical") bucket.critical += 1;
    severityByStore.set(item.store_id, bucket);
  }

  return dimStores
    .map((store) => {
      const counts = severityByStore.get(store.store_id) ?? { info: 0, warning: 0, critical: 0 };
      return {
        storeId: store.store_id,
        storeName: store.store_name,
        tradeAreaProfile: store.trade_area_profile,
        totalSales: salesByStore.get(store.store_id) ?? 0,
        totalTransactions: transactionsByStore.get(store.store_id) ?? 0,
        exceptionCount: counts.info + counts.warning + counts.critical,
        severityCounts: counts,
      };
    })
    .sort((a, b) => a.storeId - b.storeId);
}

export function shapeStoresSummary(summary: StoresSummaryPayload): StoresIndexEntry[] {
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
    offline: async (freshness) => {
      const [dimStoresMod, storeMetricsMod, anomaliesMod] = await Promise.all([
        import("@/fixtures/dim-stores.json"),
        import("@/fixtures/store-metrics.json"),
        import("@/fixtures/anomalies.json"),
      ]);
      const entries = shapeStoresIndexData(
        dimStoresMod.default as unknown as DimStoreRaw[],
        storeMetricsMod.default as unknown as StoreMetricsRaw,
        anomaliesMod.default as unknown as AnomaliesRaw,
      );
      return { entries, freshness };
    },
  });
}

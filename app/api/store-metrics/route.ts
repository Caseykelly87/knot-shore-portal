import { makeProxyRoute } from "@/lib/proxy-route";
import { queryOfflineRows } from "@/lib/offline-query";
import { loadStoreMetricsFixture } from "@/lib/fixture-loader";

export const GET = makeProxyRoute({
  path: "/api/store-metrics",
  upstreamPath: "/store-metrics",
  loadFixture: loadStoreMetricsFixture,
  offlineResponse: (params) =>
    queryOfflineRows(loadStoreMetricsFixture().items, params),
});

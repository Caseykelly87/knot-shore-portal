import { makeProxyRoute } from "@/lib/proxy-route";
import { queryOfflineRows } from "@/lib/offline-query";
import { FIXTURE_WINDOW_HEADER, fixtureWindowValue, rowCoverage } from "@/lib/fixture-window";
import { loadStoreMetricsFixture } from "@/lib/fixture-loader";

export const GET = makeProxyRoute({
  path: "/api/store-metrics",
  upstreamPath: "/store-metrics",
  loadFixture: loadStoreMetricsFixture,
  coverage: () => rowCoverage(loadStoreMetricsFixture().items),
  fixtureHeaders: () => ({
    [FIXTURE_WINDOW_HEADER]: fixtureWindowValue(loadStoreMetricsFixture().items),
  }),
  offlineResponse: (params) =>
    queryOfflineRows(loadStoreMetricsFixture().items, params),
});

import { makeProxyRoute } from "@/lib/proxy-route";
import { queryOfflineRows } from "@/lib/offline-query";
import { loadAnomaliesFixture } from "@/lib/fixture-loader";

export const GET = makeProxyRoute({
  path: "/api/anomalies",
  upstreamPath: "/anomalies",
  loadFixture: loadAnomaliesFixture,
  offlineResponse: (params) =>
    queryOfflineRows(loadAnomaliesFixture().items, params, { severityLevel: true, ruleId: true }),
});

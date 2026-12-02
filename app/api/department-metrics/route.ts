import { makeProxyRoute } from "@/lib/proxy-route";
import { queryOfflineRows } from "@/lib/offline-query";
import { loadDepartmentMetricsFixture } from "@/lib/fixture-loader";

export const GET = makeProxyRoute({
  path: "/api/department-metrics",
  upstreamPath: "/department-metrics",
  loadFixture: loadDepartmentMetricsFixture,
  offlineResponse: (params) =>
    queryOfflineRows(loadDepartmentMetricsFixture().items, params, { departmentId: true }),
});

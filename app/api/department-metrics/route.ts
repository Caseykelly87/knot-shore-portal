import { makeProxyRoute } from "@/lib/proxy-route";
import { queryOfflineRows } from "@/lib/offline-query";
import { FIXTURE_WINDOW_HEADER, fixtureWindowValue, rowCoverage } from "@/lib/fixture-window";
import { loadDepartmentMetricsFixture } from "@/lib/fixture-loader";

export const GET = makeProxyRoute({
  path: "/api/department-metrics",
  upstreamPath: "/department-metrics",
  loadFixture: loadDepartmentMetricsFixture,
  coverage: () => rowCoverage(loadDepartmentMetricsFixture().items),
  fixtureHeaders: () => ({
    [FIXTURE_WINDOW_HEADER]: fixtureWindowValue(loadDepartmentMetricsFixture().items),
  }),
  offlineResponse: (params) =>
    queryOfflineRows(loadDepartmentMetricsFixture().items, params, { departmentId: true }),
});

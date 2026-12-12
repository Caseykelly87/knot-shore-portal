import { makeProxyRoute } from "@/lib/proxy-route";
import { loadDashboardSummaryFixture } from "@/lib/fixture-loader";

// The fixture is one answer for one range, so during an outage it can
// stand in only for a request for exactly that range.
export const GET = makeProxyRoute({
  path: "/api/dashboard-summary",
  upstreamPath: "/dashboard-summary",
  loadFixture: loadDashboardSummaryFixture,
  coverage: () => {
    const { start_date, end_date } = loadDashboardSummaryFixture();
    return { start: start_date, end: end_date, exact: true };
  },
});

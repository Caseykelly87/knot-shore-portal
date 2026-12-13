import { makeProxyRoute } from "@/lib/proxy-route";
import { loadDimStoresFixture } from "@/lib/fixture-loader";
import { SNAPSHOT_DATA_THROUGH } from "@/lib/api-snapshots";

// The store list as of the frozen window. The chain opens stores after
// it, so during an outage the list is not known and the route says so.
export const GET = makeProxyRoute({
  path: "/api/dim-stores",
  upstreamPath: "/dim-stores",
  loadFixture: loadDimStoresFixture,
  coverage: () => ({ start: null, end: SNAPSHOT_DATA_THROUGH, never: true }),
});

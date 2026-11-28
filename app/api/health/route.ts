import { makeProxyRoute } from "@/lib/proxy-route";
import { loadHealthFixture } from "@/lib/fixture-loader";
import { stripPathFields } from "@/lib/health";

// Offline mode serves fixtures/health.json, which describes the portal
// itself: the bundled fixtures are its only dependency, so it reports
// healthy and marks the macro pipeline as not used. Online mode relays
// the upstream API's health with any filesystem path fields removed.
export const GET = makeProxyRoute({
  path: "/api/health",
  upstreamPath: "/health",
  loadFixture: loadHealthFixture,
  transformUpstream: stripPathFields,
  onUpstreamFailure: {
    body: {
      status: "upstream_unreachable",
      version: "unknown",
      grocery_pipeline: { status: "unavailable" },
      macro_pipeline: { status: "unavailable" },
    },
    status: 503,
  },
});

import { makeProxyRoute } from "@/lib/proxy-route";
import { loadHealthFixture } from "@/lib/fixture-loader";
import { stripPathFields } from "@/lib/health";

// Offline mode serves fixtures/health.json, which describes the portal
// itself in the API's /health shape: every grocery data set comes from a
// bundled fixture and is readable, and the macro pipeline is not
// configured because the portal never reads it. Online mode relays the
// upstream API's health, status code included, with any path field
// removed.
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

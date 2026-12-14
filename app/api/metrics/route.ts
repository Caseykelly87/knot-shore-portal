import { NextRequest, NextResponse } from "next/server";
import { isBearerAuthorized } from "@/lib/bearer";
import { registry } from "@/lib/metrics";

// Force per-request evaluation. Next.js 14 prerendered a GET handler at
// build time unless it read the request, and served that build-time output,
// so counter increments from other routes never showed up. Since Next 15 a
// GET handler is not cached by default; the directive keeps that explicit.
export const dynamic = "force-dynamic";

/**
 * Prometheus metrics endpoint. Returns the portal's registry contents
 * in Prometheus text exposition format to a scraper that sends
 * `Authorization: Bearer $METRICS_TOKEN`. Any other request, and every
 * request while METRICS_TOKEN is unset, gets a plain 404, so the route
 * does not show that it exists.
 */
export async function GET(req: NextRequest) {
  const token = process.env.METRICS_TOKEN;
  if (!token || !isBearerAuthorized(req.headers.get("authorization"), token)) {
    return new NextResponse(null, { status: 404 });
  }
  const body = await registry.metrics();
  return new NextResponse(body, {
    status: 200,
    headers: {
      "content-type": registry.contentType,
    },
  });
}

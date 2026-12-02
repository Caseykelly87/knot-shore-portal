/**
 * Server-side fetcher for the detection-quality measurement payload.
 *
 * Offline, the bundled fixture is imported directly: no request
 * context and no network, so the page prerenders. Online, the API's
 * /insights/detection-quality is read directly and cached under the
 * shared data tag; if the API fails, the bundled fixture is used.
 */

import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import type { DetectionQuality } from "@/lib/types";

export async function fetchDetectionQuality(): Promise<DetectionQuality> {
  return loadPageData("detection-quality", {
    online: (budget) => fetchUpstreamJson<DetectionQuality>("/insights/detection-quality", budget),
    offline: async () => {
      const mod = await import("@/fixtures/insights-detection-quality.json");
      return mod.default as unknown as DetectionQuality;
    },
  });
}

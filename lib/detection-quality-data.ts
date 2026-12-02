/**
 * Server-side fetcher for the detection-quality measurement payload.
 *
 * Offline, the bundled fixture is imported directly: no request
 * context and no network, so the page prerenders. Online, the API's
 * /insights/detection-quality is read directly and cached under the
 * shared data tag; if the API fails, the bundled fixture is used.
 *
 * The report is the evaluation of the frozen reference window and is
 * not refreshed by the daily pipeline, so the page also reads the data's
 * freshness to say how far the other pages run past it.
 */

import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson, type UpstreamBudget } from "@/lib/upstream";
import { validateDetectionQuality, validateFreshness } from "@/lib/summary-validate";
import { freshnessFromApi, type PageFreshness } from "@/lib/data-source-state";
import type { DetectionQuality } from "@/lib/types";

export interface DetectionQualityPageData {
  report: DetectionQuality;
  freshness: PageFreshness;
}

function readReport(budget: UpstreamBudget): Promise<DetectionQuality> {
  return fetchUpstreamJson<DetectionQuality>("/insights/detection-quality", budget, {
    validate: validateDetectionQuality,
  });
}

async function bundledReport(): Promise<DetectionQuality> {
  const mod = await import("@/fixtures/insights-detection-quality.json");
  return mod.default as unknown as DetectionQuality;
}

export async function fetchDetectionQuality(): Promise<DetectionQuality> {
  return loadPageData("detection-quality", {
    online: readReport,
    offline: bundledReport,
  });
}

export async function fetchDetectionQualityPage(): Promise<DetectionQualityPageData> {
  return loadPageData("detection-quality", {
    online: async (budget) => {
      const [report, freshness] = await Promise.all([
        readReport(budget),
        fetchUpstreamJson<unknown>("/freshness", budget, { validate: validateFreshness }),
      ]);
      return { report, freshness: freshnessFromApi(freshness) };
    },
    offline: async (freshness) => ({ report: await bundledReport(), freshness }),
  });
}

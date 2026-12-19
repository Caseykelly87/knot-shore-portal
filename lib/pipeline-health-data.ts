/**
 * Server-side loader for the pipeline page.
 *
 * The page shows the pipeline as it is now, so it never falls back to the
 * portal's fixtures: a page built from them would describe runs that did
 * not happen. Online, it reads the API's /health/pipeline, cached for
 * PIPELINE_PAGE_SECONDS (and cleared with the data pages after a pipeline
 * run). If the API does not answer, the page says so and is rendered
 * again on the first visit after FALLBACK_RETRY_SECONDS. Offline (demo
 * mode) there is no API and no run log, and the page says that.
 */

import { getApiMode } from "@/lib/api-mode";
import type { PipelineHealthPayload } from "@/lib/api-types";
import { logger } from "@/lib/logger";
import { validatePipelineHealth } from "@/lib/summary-validate";
import { createUpstreamBudget, fetchUpstreamJsonFresh, shortenPageLifetime } from "@/lib/upstream";

/** How old the page's answer may be. The page's own revalidate repeats it as a literal. */
export const PIPELINE_PAGE_SECONDS = 300;

export type PipelinePageData =
  | { kind: "live"; health: PipelineHealthPayload }
  | { kind: "unavailable" }
  | { kind: "demo" };

export async function fetchPipelinePage(): Promise<PipelinePageData> {
  if (getApiMode() === "offline") return { kind: "demo" };
  try {
    const health = await fetchUpstreamJsonFresh<PipelineHealthPayload>(
      "/health/pipeline",
      createUpstreamBudget(),
      PIPELINE_PAGE_SECONDS,
      { validate: validatePipelineHealth },
    );
    return { kind: "live", health };
  } catch (err) {
    logger.warn(
      {
        event: "page_upstream_unavailable",
        page: "/pipeline",
        error: err instanceof Error ? err.message : String(err),
      },
      "pipeline page rendered without the API",
    );
    await shortenPageLifetime();
    return { kind: "unavailable" };
  }
}

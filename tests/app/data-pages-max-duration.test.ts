import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

// Static imports, as in static-pages-revalidate.test.ts, so loading the
// page modules happens at collection time and not inside a test.
import * as dashboardPage from "@/app/(dashboard)/page";
import * as storesPage from "@/app/stores/page";
import * as storePage from "@/app/stores/[id]/page";
import * as departmentsPage from "@/app/departments/page";
import * as departmentPage from "@/app/departments/[id]/page";
import * as exceptionsPage from "@/app/exceptions/page";
import * as detectionQualityPage from "@/app/about/detection-quality/page";
import * as pipelinePage from "@/app/pipeline/page";
import { PAGE_UPSTREAM_BUDGET_MS } from "@/lib/api-mode";

/**
 * A render that wakes the API may wait the whole page budget for it and
 * then still has to build the page, from the API or from the fixtures.
 * Next reads maxDuration from a literal in each page, so this checks the
 * literal against the budget.
 */
const RENDER_MARGIN_MS = 5_000;

describe.each([
  ["/", dashboardPage],
  ["/stores", storesPage],
  ["/stores/[id]", storePage],
  ["/departments", departmentsPage],
  ["/departments/[id]", departmentPage],
  ["/exceptions", exceptionsPage],
  ["/about/detection-quality", detectionQualityPage],
  ["/pipeline", pipelinePage],
])("%s", (_path, mod) => {
  it("may run long enough to wait out the page budget and still render", () => {
    const maxDuration = (mod as { maxDuration?: unknown }).maxDuration;
    expect(typeof maxDuration).toBe("number");
    expect((maxDuration as number) * 1000).toBeGreaterThanOrEqual(PAGE_UPSTREAM_BUDGET_MS + RENDER_MARGIN_MS);
  });
});

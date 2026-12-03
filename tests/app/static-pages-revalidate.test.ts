import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

// Static imports, so loading the page modules and their component graphs
// happens at collection time and not inside a test, where on a slow
// machine it ran past the 5 second timeout.
import * as dashboardPage from "@/app/(dashboard)/page";
import * as storesPage from "@/app/stores/page";
import * as departmentsPage from "@/app/departments/page";
import * as exceptionsPage from "@/app/exceptions/page";
import * as detectionQualityPage from "@/app/about/detection-quality/page";

/**
 * The prerendered data pages are rendered again at least hourly. The
 * re-render reads the cached API results, so it costs no API call, and it
 * recomputes the stale badge against the current date; without it a page
 * cached before the pipeline stopped would never show the badge.
 */
describe.each([
  ["/", dashboardPage],
  ["/stores", storesPage],
  ["/departments", departmentsPage],
  ["/exceptions", exceptionsPage],
  ["/about/detection-quality", detectionQualityPage],
])("%s", (_path, mod) => {
  it("is re-rendered at least every hour", () => {
    expect((mod as { revalidate?: unknown }).revalidate).toBe(3600);
  });
});

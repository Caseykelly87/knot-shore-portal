import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

/**
 * The prerendered data pages are rendered again at least hourly. The
 * re-render reads the cached API results, so it costs no API call, and it
 * recomputes the stale badge against the current date; without it a page
 * cached before the pipeline stopped would never show the badge.
 */
describe.each([
  ["/", () => import("@/app/(dashboard)/page")],
  ["/stores", () => import("@/app/stores/page")],
  ["/departments", () => import("@/app/departments/page")],
  ["/exceptions", () => import("@/app/exceptions/page")],
  ["/about/detection-quality", () => import("@/app/about/detection-quality/page")],
])("%s", (_path, load) => {
  it("is re-rendered at least every hour", async () => {
    const mod = (await load()) as { revalidate?: unknown };
    expect(mod.revalidate).toBe(3600);
  });
});

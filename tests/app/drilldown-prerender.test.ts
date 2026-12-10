import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import * as storePage from "@/app/stores/[id]/page";
import * as departmentPage from "@/app/departments/[id]/page";
import manifest from "@/fixtures/api-snapshots/manifest.json";

/**
 * The drilldowns are prerendered like the five data pages: built at
 * build time for every store and department, served from the page cache
 * until the data tag is revalidated, and rendered again at least hourly
 * so the stale badge follows the date. A visitor never waits on an API
 * that is starting from zero. Any other id is still rendered on request,
 * so a bad link gets the route's own not-found view
 * (tests/app/drilldown-id-parsing.test.tsx).
 */
type DrilldownModule = {
  revalidate?: unknown;
  dynamicParams?: unknown;
  generateStaticParams?: () => Array<{ id: string }> | Promise<Array<{ id: string }>>;
};

// The ids in the data: the stores and departments the API snapshots hold.
describe.each([
  ["/stores/[id]", storePage as DrilldownModule, manifest.store_ids.map(String)],
  ["/departments/[id]", departmentPage as DrilldownModule, manifest.department_ids.map(String)],
])("%s", (_route, mod, ids) => {
  it("is built for every id in the data", async () => {
    expect(mod.generateStaticParams).toBeTypeOf("function");
    const params = await mod.generateStaticParams!();
    expect(params.map((p) => p.id)).toEqual(ids);
  });

  it("is re-rendered at least every hour", () => {
    expect(mod.revalidate).toBe(3600);
  });

  it("renders an id that was not built on its first request, so a store that opens later appears without a rebuild", () => {
    expect(mod.dynamicParams).toBe(true);
  });
});

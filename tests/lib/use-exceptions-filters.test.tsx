import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook } from "@testing-library/react";

/**
 * The exceptions page keeps its filters in the URL, so a filtered view
 * can be shared and survives a reload. The hook has no state of its
 * own: these tests drive it through the pieces Next supplies (the
 * search string, the path and the router) and check the filters it
 * reads and the URL it asks the router to move to.
 */

const nav = vi.hoisted(() => ({
  search: "",
  pathname: "/exceptions",
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));

import { useExceptionsFilters } from "@/lib/use-exceptions-filters";

function hook(search = "") {
  nav.search = search;
  return renderHook(() => useExceptionsFilters()).result.current;
}

function lastPush(): { url: string; options: unknown } {
  const [url, options] = nav.push.mock.calls.at(-1) as [string, unknown];
  return { url, options };
}

beforeEach(() => {
  nav.push.mockClear();
  nav.pathname = "/exceptions";
  nav.search = "";
});

describe("reading filters from the URL", () => {
  it("has no filters and none active for a bare URL", () => {
    const { filters, hasActiveFilters } = hook();
    expect(filters).toEqual({
      dateFrom: undefined,
      dateTo: undefined,
      severities: undefined,
      storeId: undefined,
      ruleId: undefined,
    });
    expect(hasActiveFilters).toBe(false);
  });

  it("reads every filter, splitting severities on commas and parsing the store id", () => {
    const { filters, hasActiveFilters } = hook(
      "from=2025-03-01&to=2025-03-31&severity=high,medium&store=3&rule=revenue_band",
    );
    expect(filters).toEqual({
      dateFrom: "2025-03-01",
      dateTo: "2025-03-31",
      severities: ["high", "medium"],
      storeId: 3,
      ruleId: "revenue_band",
    });
    expect(hasActiveFilters).toBe(true);
  });

  it("drops a store id that is not a number instead of filtering on NaN", () => {
    const { filters, hasActiveFilters } = hook("store=abc");
    expect(filters.storeId).toBeUndefined();
    expect(hasActiveFilters).toBe(false);
  });

  it("treats empty parameters as absent", () => {
    const { filters, hasActiveFilters } = hook("from=&to=&severity=&store=&rule=");
    expect(filters.dateFrom).toBeUndefined();
    expect(filters.dateTo).toBeUndefined();
    expect(filters.severities).toBeUndefined();
    expect(filters.storeId).toBeUndefined();
    expect(filters.ruleId).toBeUndefined();
    expect(hasActiveFilters).toBe(false);
  });

  it("keeps store 0 as a real filter", () => {
    const { filters, hasActiveFilters } = hook("store=0");
    expect(filters.storeId).toBe(0);
    expect(hasActiveFilters).toBe(true);
  });

  it("counts a single filter as active", () => {
    expect(hook("rule=yoy_comp").hasActiveFilters).toBe(true);
  });
});

describe("updating filters", () => {
  it("adds a filter to the URL and leaves the others in place", () => {
    hook("store=2").updateFilters({ severities: ["high", "low"] });
    const { url, options } = lastPush();
    const params = new URL(url, "http://x").searchParams;
    expect(url.startsWith("/exceptions?")).toBe(true);
    expect(params.get("store")).toBe("2");
    expect(params.get("severity")).toBe("high,low");
    expect(options).toEqual({ scroll: false });
  });

  it("changes only the keys it is given", () => {
    hook("from=2025-01-01&to=2025-02-01&rule=yoy_comp").updateFilters({ dateTo: "2025-06-30" });
    const params = new URL(lastPush().url, "http://x").searchParams;
    expect(params.get("from")).toBe("2025-01-01");
    expect(params.get("to")).toBe("2025-06-30");
    expect(params.get("rule")).toBe("yoy_comp");
  });

  it("removes a filter set to undefined, an empty string or an empty list", () => {
    hook("from=2025-01-01&severity=high&store=4&rule=yoy_comp").updateFilters({
      dateFrom: "",
      severities: [],
      storeId: undefined,
    });
    const params = new URL(lastPush().url, "http://x").searchParams;
    expect(Array.from(params.keys())).toEqual(["rule"]);
  });

  it("writes store 0 to the URL, not an empty value", () => {
    hook().updateFilters({ storeId: 0 });
    expect(lastPush().url).toBe("/exceptions?store=0");
  });

  it("goes to the bare path when the last filter is removed", () => {
    hook("rule=yoy_comp").updateFilters({ ruleId: undefined });
    expect(lastPush().url).toBe("/exceptions");
  });

  it("builds URLs on the current path", () => {
    nav.pathname = "/exceptions/archive";
    hook().updateFilters({ ruleId: "revenue_band" });
    expect(lastPush().url).toBe("/exceptions/archive?rule=revenue_band");
  });

  it("round-trips: a URL it wrote reads back as the filters that were set", () => {
    hook().updateFilters({
      dateFrom: "2025-05-01",
      severities: ["medium"],
      storeId: 7,
      ruleId: "gross_margin_band",
    });
    const url = lastPush().url;
    const back = hook(url.slice(url.indexOf("?") + 1)).filters;
    expect(back).toEqual({
      dateFrom: "2025-05-01",
      dateTo: undefined,
      severities: ["medium"],
      storeId: 7,
      ruleId: "gross_margin_band",
    });
  });
});

describe("clearing filters", () => {
  it("goes to the bare path without scrolling, dropping every parameter", () => {
    hook("from=2025-01-01&severity=high&store=4&rule=yoy_comp&other=kept").clearFilters();
    const { url, options } = lastPush();
    expect(url).toBe("/exceptions");
    expect(options).toEqual({ scroll: false });
  });
});

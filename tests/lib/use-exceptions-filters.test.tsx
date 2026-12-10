import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ExceptionsQuery } from "@/lib/exceptions-query";

/**
 * The exceptions view is in the URL and the server renders it. The hook
 * moves the URL: these tests check the URL it asks the router for.
 */

const nav = vi.hoisted(() => ({ pathname: "/exceptions", push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));

import { useExceptionsFilters } from "@/lib/use-exceptions-filters";

function hook(query: ExceptionsQuery) {
  return renderHook(() => useExceptionsFilters(query)).result.current;
}

function lastUrl(): string {
  return nav.push.mock.calls.at(-1)?.[0] as string;
}

beforeEach(() => {
  nav.push.mockClear();
  nav.pathname = "/exceptions";
});

describe("useExceptionsFilters", () => {
  it("goes back to the first page when a filter changes: the old page may be past the new end", () => {
    const { updateFilters } = hook({ page: 7, storeId: 3 });
    act(() => updateFilters({ severity: "critical" }));
    expect(lastUrl()).toBe("/exceptions?severity=critical&store=3");
    expect(nav.push.mock.calls.at(-1)?.[1]).toEqual({ scroll: false });
  });

  it("removes a filter set to undefined and keeps the others", () => {
    const { updateFilters } = hook({ page: 1, severity: "info", ruleId: "yoy_comp" });
    act(() => updateFilters({ ruleId: undefined }));
    expect(lastUrl()).toBe("/exceptions?severity=info");
  });

  it("clears every filter to the bare path", () => {
    const { clearFilters } = hook({ page: 3, severity: "warning", dateFrom: "2025-01-01" });
    act(() => clearFilters());
    expect(lastUrl()).toBe("/exceptions");
  });

  it("keeps the current path", () => {
    nav.pathname = "/portal/exceptions";
    const { updateFilters } = hook({ page: 1 });
    act(() => updateFilters({ storeId: 0 }));
    expect(lastUrl()).toBe("/portal/exceptions?store=0");
  });

  it("reports filters as active only when one is set, not for a page number", () => {
    expect(hook({ page: 4 }).hasActiveFilters).toBe(false);
    expect(hook({ page: 1, dateTo: "2025-01-31" }).hasActiveFilters).toBe(true);
  });
});

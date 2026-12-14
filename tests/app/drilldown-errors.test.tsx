import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/store-data", async (orig) => ({
  ...(await orig<typeof import("@/lib/store-data")>()),
  fetchStoreData: vi.fn(),
}));
vi.mock("@/lib/department-data", async (orig) => ({
  ...(await orig<typeof import("@/lib/department-data")>()),
  fetchDepartmentData: vi.fn(),
}));

import { fetchStoreData } from "@/lib/store-data";
import { fetchDepartmentData } from "@/lib/department-data";
import { NoOfflineCopyError, NotFoundError } from "@/lib/errors";
import { render, screen } from "@testing-library/react";
import StorePage from "@/app/stores/[id]/page";
import DepartmentPage from "@/app/departments/[id]/page";

/**
 * A drilldown answers 404 only when the store or department is not in
 * the data. Any other failure, such as the upstream API being down,
 * must reach the route's error boundary instead of looking like a bad
 * link.
 */

function isNextNotFound(err: unknown): boolean {
  return (err as { digest?: string })?.digest === "NEXT_HTTP_ERROR_FALLBACK;404";
}

describe("drilldown pages", () => {
  beforeEach(() => {
    vi.mocked(fetchStoreData).mockReset();
    vi.mocked(fetchDepartmentData).mockReset();
  });

  it("store page: a store missing from the data is a 404", async () => {
    vi.mocked(fetchStoreData).mockRejectedValue(new NotFoundError("Store 3 not found"));
    const err = await StorePage({ params: Promise.resolve({ id: "3" }) }).catch((e) => e);
    expect(isNextNotFound(err)).toBe(true);
  });

  it("store page: an upstream failure is rethrown, not turned into a 404", async () => {
    vi.mocked(fetchStoreData).mockRejectedValue(new Error("paginated fetch failed: 503"));
    const err = await StorePage({ params: Promise.resolve({ id: "3" }) }).catch((e) => e);
    expect(isNextNotFound(err)).toBe(false);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("paginated fetch failed: 503");
  });

  it("store page: a store with no offline copy during an API failure says so, not 404", async () => {
    vi.mocked(fetchStoreData).mockRejectedValue(new NoOfflineCopyError("Store 25 has no snapshot"));
    render(await StorePage({ params: Promise.resolve({ id: "25" }) }));
    const note = screen.getByTestId("store-no-offline-copy");
    expect(note).toHaveTextContent("Store 25");
    expect(note).toHaveTextContent(/no offline copy/i);
    expect(note).toHaveTextContent(/could not be reached/i);
  });

  it("department page: an upstream failure is rethrown, not turned into a 404", async () => {
    vi.mocked(fetchDepartmentData).mockRejectedValue(new Error("dim-stores fetch failed: status 502"));
    const err = await DepartmentPage({ params: Promise.resolve({ id: "4" }) }).catch((e) => e);
    expect(isNextNotFound(err)).toBe(false);
    expect((err as Error).message).toBe("dim-stores fetch failed: status 502");
  });

  it("department page: an unknown department is a 404", async () => {
    vi.mocked(fetchDepartmentData).mockRejectedValue(new NotFoundError("Department 4 not found"));
    const err = await DepartmentPage({ params: Promise.resolve({ id: "4" }) }).catch((e) => e);
    expect(isNextNotFound(err)).toBe(true);
  });
});

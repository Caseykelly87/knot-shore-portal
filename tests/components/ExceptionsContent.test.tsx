import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/exceptions",
  useRouter: () => ({ push: nav.push }),
}));

import { ExceptionsContent } from "@/components/exceptions/ExceptionsContent";
import type { ExceptionsPageData } from "@/lib/exceptions-data-server";
import type { ExceptionRow } from "@/lib/exceptions-data";

function row(i: number): ExceptionRow {
  return {
    date: `2025-03-${String(28 - (i % 28)).padStart(2, "0")}`,
    storeId: 1,
    storeName: "Knot Shore - Kirkwood",
    ruleId: "revenue_band",
    severity: "warning",
    actualValue: 1,
    expectedLow: 2,
    expectedHigh: 3,
    distanceFromBand: 1,
    severityScore: 0.5,
    description: `row ${i}`,
  };
}

function data(over: Partial<ExceptionsPageData> = {}): Omit<ExceptionsPageData, "freshness"> {
  return {
    query: { page: 1 },
    rows: Array.from({ length: 50 }, (_, i) => row(i)),
    total: 120,
    pageSize: 50,
    pageCount: 3,
    window: {
      severityCounts: { info: 70, warning: 40, critical: 10 },
      total: 120,
      storeDays: 900,
      start: "2025-01-01",
      end: "2025-03-28",
    },
    ruleOptions: ["revenue_band", "yoy_comp"],
    storeOptions: [
      { id: 1, name: "Knot Shore - Kirkwood" },
      { id: 2, name: "Knot Shore - Chesterfield" },
    ],
    offlineCopy: null,
    ...over,
  };
}

afterEach(() => {
  cleanup();
  nav.push.mockClear();
});

describe("ExceptionsContent: one server page of flags", () => {
  it("renders the rows it was given, in the order given", () => {
    render(<ExceptionsContent data={data()} />);
    const buttons = screen.getAllByRole("button", { name: /show details/i });
    expect(buttons).toHaveLength(50);
    expect(screen.getAllByText(/^row \d+$/).map((el) => el.textContent).slice(0, 3)).toEqual(["row 0", "row 1", "row 2"]);
  });

  it("shows the window's severity counts and the matching count", () => {
    render(<ExceptionsContent data={data({ total: 40, query: { page: 1, severity: "warning" } })} />);
    expect(screen.getByTestId("exceptions-matching-count")).toHaveTextContent("40");
    expect(screen.getByText("Critical").parentElement?.parentElement).toHaveTextContent("10");
    expect(screen.getByTestId("exceptions-matching")).toHaveTextContent("40 of 120 exceptions");
  });

  it("pages with links that carry the filters", () => {
    render(<ExceptionsContent data={data({ query: { page: 2, storeId: 1 } })} />);
    const pager = screen.getByTestId("exceptions-pager");
    expect(pager).toHaveTextContent("Showing 51 to 100 of 120 (page 2 of 3)");
    expect(within(pager).getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/exceptions?store=1");
    expect(within(pager).getByRole("link", { name: "Next" })).toHaveAttribute("href", "/exceptions?store=1&page=3");
  });

  it("has no previous link on the first page, no next link on the last, and no pager for one page", () => {
    render(<ExceptionsContent data={data()} />);
    expect(within(screen.getByTestId("exceptions-pager")).queryByRole("link", { name: "Previous" })).toBeNull();
    cleanup();
    render(<ExceptionsContent data={data({ query: { page: 3 }, rows: [row(1)] })} />);
    expect(within(screen.getByTestId("exceptions-pager")).queryByRole("link", { name: "Next" })).toBeNull();
    cleanup();
    render(<ExceptionsContent data={data({ total: 20, pageCount: 1, rows: [row(1)] })} />);
    expect(screen.queryByTestId("exceptions-pager")).toBeNull();
  });

  it("links each rule to its filtered view, and the active rule back to all rules", () => {
    render(<ExceptionsContent data={data({ query: { page: 2, ruleId: "yoy_comp" } })} />);
    expect(screen.getByRole("link", { name: "Year-over-year comp" })).toHaveAttribute("href", "/exceptions");
    expect(screen.getByRole("link", { name: "Revenue band" })).toHaveAttribute("href", "/exceptions?rule=revenue_band");
  });

  it("moves the URL to the first page of the new view when a severity is chosen", () => {
    render(<ExceptionsContent data={data({ query: { page: 3 } })} />);
    fireEvent.click(screen.getByRole("button", { name: "critical" }));
    expect(nav.push).toHaveBeenCalledWith("/exceptions?severity=critical", { scroll: false });
  });

  it("clears the severity when the active one is chosen again", () => {
    render(<ExceptionsContent data={data({ query: { page: 1, severity: "info", storeId: 2 } })} />);
    const info = screen.getByRole("button", { name: "info" });
    expect(info).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(info);
    expect(nav.push).toHaveBeenCalledWith("/exceptions?store=2", { scroll: false });
  });
});

describe("ExceptionsContent: empty states", () => {
  it("says when the filters match nothing and offers to clear them", () => {
    render(<ExceptionsContent data={data({ query: { page: 1, storeId: 99 }, rows: [], total: 0, pageCount: 0 })} />);
    const empty = screen.getByTestId("exceptions-empty");
    expect(empty).toHaveTextContent("No exceptions match the current filters.");
    expect(within(empty).getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/exceptions");
  });

  it("says when the window has no flags at all", () => {
    const none = data({
      rows: [],
      total: 0,
      pageCount: 0,
      window: { severityCounts: { info: 0, warning: 0, critical: 0 }, total: 0, storeDays: null, start: null, end: null },
      ruleOptions: [],
    });
    render(<ExceptionsContent data={none} />);
    expect(screen.getByTestId("exceptions-empty")).toHaveTextContent("No exceptions were flagged in this window.");
  });

  it("says when the page is past the end and links to the last page", () => {
    render(<ExceptionsContent data={data({ query: { page: 9, severity: "warning" }, rows: [], total: 120 })} />);
    const empty = screen.getByTestId("exceptions-empty");
    expect(empty).toHaveTextContent("Page 9 is past the last page of these results.");
    expect(within(empty).getByRole("link", { name: "Go to page 3" })).toHaveAttribute(
      "href",
      "/exceptions?severity=warning&page=3",
    );
  });
});

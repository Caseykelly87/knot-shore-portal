import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";

const { fetchExceptionsPage } = vi.hoisted(() => ({ fetchExceptionsPage: vi.fn() }));
vi.mock("@/lib/exceptions-data-server", () => ({ fetchExceptionsPage }));
vi.mock("@/components/exceptions/ExceptionsContent", () => ({ ExceptionsContent: () => null }));

import ExceptionsPage from "@/app/exceptions/page";
import type { ExceptionsPageData } from "@/lib/exceptions-data-server";
import type { ExceptionRow } from "@/lib/exceptions-data";

function row(date: string, storeId: number): ExceptionRow {
  return {
    date,
    storeId,
    storeName: `Store ${storeId}`,
    ruleId: "gross_margin_band",
    severity: "critical",
    actualValue: 0.95,
    expectedLow: 0.262,
    expectedHigh: 0.548,
    distanceFromBand: 0.4,
    severityScore: 2.8,
    description: "",
  };
}

function pageData(over: Partial<ExceptionsPageData> = {}, window: Partial<ExceptionsPageData["window"]> = {}): ExceptionsPageData {
  return {
    query: { page: 1 },
    rows: [row("2024-01-10", 2), row("2024-01-01", 1)],
    total: 5,
    pageSize: 50,
    pageCount: 1,
    window: {
      severityCounts: { info: 1, warning: 1, critical: 3 },
      total: 5,
      storeDays: 20,
      start: "2024-01-01",
      end: "2024-01-10",
      ...window,
    },
    ruleOptions: ["gross_margin_band"],
    storeOptions: [
      { id: 1, name: "Store 1" },
      { id: 2, name: "Store 2" },
    ],
    offlineCopy: null,
    freshness: { source: "database", dataThrough: "2024-01-10", stale: false, portalReason: null },
    ...over,
  };
}

async function renderPage(data: ExceptionsPageData, searchParams: Record<string, string> = {}) {
  fetchExceptionsPage.mockResolvedValue(data);
  render(await ExceptionsPage({ searchParams }));
}

afterEach(() => {
  cleanup();
  fetchExceptionsPage.mockReset();
});

describe("/exceptions reads its view from the URL", () => {
  it("asks the loader for the filters and page in the search params", async () => {
    await renderPage(pageData(), { severity: "warning", store: "3", rule: "yoy_comp", page: "2", junk: "x" });
    expect(fetchExceptionsPage).toHaveBeenCalledWith({ page: 2, severity: "warning", storeId: 3, ruleId: "yoy_comp" });
  });

  it("asks for the first page of every flag when the URL has no view", async () => {
    await renderPage(pageData());
    expect(fetchExceptionsPage).toHaveBeenCalledWith({ page: 1 });
  });

  it("states the window's count in the heading, whatever the filters", async () => {
    await renderPage(pageData({ total: 1, query: { page: 1, severity: "info" } }));
    expect(screen.getByText(/5 exceptions flagged from/)).toBeInTheDocument();
  });
});

describe("/exceptions explains what its rows are", () => {
  it("says the simulator plants faults on purpose for the rules to catch", async () => {
    await renderPage(pageData());
    const note = screen.getByTestId("exceptions-context");
    expect(note).toHaveTextContent(/simulat/i);
    expect(note).toHaveTextContent(/on purpose/i);
    expect(note).toHaveTextContent(/95% margin/);
    expect(note).toHaveTextContent(/negative margin/);
    expect(note).toHaveTextContent(/not a sign that a store is broken/i);
  });

  it("links to the detection-quality figures", async () => {
    await renderPage(pageData());
    const link = within(screen.getByTestId("exceptions-context")).getByRole("link");
    expect(link).toHaveAttribute("href", "/about/detection-quality");
  });

  it("puts the count in proportion to the store-days the API counted", async () => {
    await renderPage(pageData());
    expect(screen.getByTestId("exceptions-rate")).toHaveTextContent(
      "5 flags over 20 store-days (each store counted from the day it opened, 2024-01-01 to 2024-01-10): 25 per 100 store-days.",
    );
  });

  it("leaves the proportion out when the API sent no store-days", async () => {
    await renderPage(pageData({}, { storeDays: null }));
    expect(screen.queryByTestId("exceptions-rate")).toBeNull();
  });

  it("leaves the proportion out when there are no flags to measure", async () => {
    await renderPage(pageData({ rows: [], total: 0 }, { total: 0, severityCounts: { info: 0, warning: 0, critical: 0 }, start: null, end: null, storeDays: null }));
    expect(screen.queryByTestId("exceptions-rate")).toBeNull();
    expect(screen.getByTestId("exceptions-context")).toBeInTheDocument();
  });
});

describe("/exceptions from an offline copy that holds only the newest flags", () => {
  it("says what the table, filters and pages cover and what the counts cover", async () => {
    await renderPage(pageData({ offlineCopy: { held: 1000, of: 1289 } }));
    const notice = screen.getByTestId("exceptions-offline-copy");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveTextContent(
      "The offline copy holds the newest 1,000 of 1,289 flags. The table, filters and pages below cover those 1,000; the severity counts cover all 1,289.",
    );
  });

  it("shows no such notice for an API answer, where every flag can be paged to", async () => {
    await renderPage(pageData());
    expect(screen.queryByTestId("exceptions-offline-copy")).toBeNull();
  });
});

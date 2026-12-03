import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";

const { fetchExceptionsData } = vi.hoisted(() => ({ fetchExceptionsData: vi.fn() }));
vi.mock("@/lib/exceptions-data-server", () => ({ fetchExceptionsData }));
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

function pageData(over: Partial<ExceptionsPageData> = {}): ExceptionsPageData {
  const rows = [row("2024-01-10", 2), row("2024-01-01", 1)];
  return {
    rows,
    uniqueSeverities: ["critical"],
    uniqueRules: ["gross_margin_band"],
    uniqueStores: [1, 2],
    storeNamesById: { 1: "Store 1", 2: "Store 2" },
    totalFlags: 5,
    truncated: false,
    windowStart: "2024-01-01",
    windowEnd: "2024-01-10",
    freshness: { source: "database", dataThrough: "2024-01-10", stale: false, portalReason: null },
    ...over,
  };
}

async function renderPage(data: ExceptionsPageData) {
  fetchExceptionsData.mockResolvedValue(data);
  render(await ExceptionsPage());
}

afterEach(() => {
  cleanup();
  fetchExceptionsData.mockReset();
});

describe("/exceptions when the API returned only part of the flags", () => {
  it("says the table, counts and filters cover only the newest flags", async () => {
    await renderPage(pageData({ totalFlags: 1500, truncated: true }));
    const notice = screen.getByTestId("exceptions-truncated");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveTextContent(
      "This table holds the newest 2 of 1,500 flags. The counts and filters below cover those 2 only.",
    );
  });

  it("shows no such notice when every flag is on the page", async () => {
    await renderPage(pageData());
    expect(screen.queryByTestId("exceptions-truncated")).toBeNull();
  });
});

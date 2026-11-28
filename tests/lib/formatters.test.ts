import { describe, it, expect } from "vitest";

import storeMetricsFixture from "@/fixtures/store-metrics.json";
import { formatMonthRange } from "@/lib/formatters";

describe("formatMonthRange", () => {
  it("labels the canonical store-metrics window from its own first and last dates", () => {
    const dates = storeMetricsFixture.items.map((i) => i.date).sort();
    expect(formatMonthRange(dates[0], dates[dates.length - 1])).toBe("Jan 2024 to Dec 2025");
  });

  it("follows the data when the window changes", () => {
    expect(formatMonthRange("2024-07-01", "2025-12-31")).toBe("Jul 2024 to Dec 2025");
    expect(formatMonthRange("2025-03-15", "2026-02-28")).toBe("Mar 2025 to Feb 2026");
  });

  it("falls back to a neutral label when the window is unknown", () => {
    expect(formatMonthRange(null, "2025-12-31")).toBe("Full data window");
  });
});

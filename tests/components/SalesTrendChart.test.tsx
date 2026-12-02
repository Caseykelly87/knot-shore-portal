import { describe, it, expect } from "vitest";
import {
  formatAxisDate,
  formatTooltipDate,
  seriesLabelFor,
} from "@/components/dashboard/SalesTrendChart";

// A sample half-year window (H2 2025). These rows let the tests assert the
// exact years the chart must surface on the axis, in the tooltip, and in
// the legend.
const h2Window = [
  { date: "2025-07-01" },
  { date: "2025-09-15" },
  { date: "2025-12-31" },
];

describe("formatAxisDate", () => {
  // Business-correctness: the axis tick must carry the year (the regression
  // this PR fixes), formatted as month + year for a multi-month window.
  it("renders month and year, never stripping the year", () => {
    expect(formatAxisDate("2025-07-01")).toBe("Jul 2025");
    expect(formatAxisDate("2024-12-31")).toBe("Dec 2024");
  });
});

describe("formatTooltipDate", () => {
  // Business-correctness: the tooltip disambiguates current vs prior-year
  // points sharing an x-position, so it must show the full date with year.
  it("renders month, day, and year", () => {
    expect(formatTooltipDate("2025-07-01")).toBe("Jul 1, 2025");
    expect(formatTooltipDate("2024-09-15")).toBe("Sep 15, 2024");
  });
});

describe("seriesLabelFor", () => {
  // The chart draws one line over the whole window, so its name is the
  // span of years it covers, read from the data. A window that grows past
  // the frozen two years must not be named after one of them.
  it("names a one-year window by its year", () => {
    expect(seriesLabelFor(h2Window)).toBe("2025");
  });

  it("names a window over several years by its first and last year", () => {
    expect(seriesLabelFor([{ date: "2024-01-01" }, { date: "2025-12-31" }])).toBe("2024 to 2025");
    expect(
      seriesLabelFor([{ date: "2024-01-01" }, { date: "2025-06-30" }, { date: "2026-12-01" }]),
    ).toBe("2024 to 2026");
  });

  it("falls back to a plain name for empty data", () => {
    expect(seriesLabelFor([])).toBe("Daily sales");
  });
});

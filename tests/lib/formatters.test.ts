import { describe, it, expect } from "vitest";

import manifest from "@/fixtures/api-snapshots/manifest.json";
import { BLANK_MARK, countWord, formatMonthRange, formatPercentOrBlank, listOf } from "@/lib/formatters";

describe("formatMonthRange", () => {
  it("labels the canonical window from the snapshots' own first and last dates", () => {
    const { start, end } = manifest.data_window;
    expect(formatMonthRange(start, end)).toBe("Jan 2024 to Dec 2025");
  });

  it("follows the data when the window changes", () => {
    expect(formatMonthRange("2024-07-01", "2025-12-31")).toBe("Jul 2024 to Dec 2025");
    expect(formatMonthRange("2025-03-15", "2026-02-28")).toBe("Mar 2025 to Feb 2026");
  });

  it("falls back to a neutral label when the window is unknown", () => {
    expect(formatMonthRange(null, "2025-12-31")).toBe("Full data window");
  });
});

describe("countWord", () => {
  it("spells small counts and uses digits past ten", () => {
    expect(countWord(0)).toBe("zero");
    expect(countWord(3)).toBe("three");
    expect(countWord(10)).toBe("ten");
    expect(countWord(11)).toBe("11");
  });
});

describe("formatIsoDate", () => {
  it("formats an ISO date without a time zone shift", async () => {
    const { formatIsoDate } = await import("@/lib/formatters");
    expect(formatIsoDate("2025-12-31")).toBe("Dec 31, 2025");
    expect(formatIsoDate("2026-01-01")).toBe("Jan 1, 2026");
  });
});

describe("listOf", () => {
  it("joins items as prose, with \"and\" before the last", () => {
    expect(listOf([])).toBe("");
    expect(listOf(["ETL"])).toBe("ETL");
    expect(listOf(["ETL", "API"])).toBe("ETL and API");
    expect(listOf(["simulator", "ETL", "API"])).toBe("simulator, ETL and API");
  });
});

describe("formatPercentOrBlank", () => {
  it("shows an unknown value as the blank mark and a real zero as 0.0%", () => {
    expect(formatPercentOrBlank(null)).toBe(BLANK_MARK);
    expect(BLANK_MARK).toBe("n/a");
    expect(formatPercentOrBlank(0)).toBe("0.0%");
    expect(formatPercentOrBlank(0.1194)).toBe("11.9%");
  });
});

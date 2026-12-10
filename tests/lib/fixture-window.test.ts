import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, it, expect } from "vitest";

import {
  FIXTURE_WINDOW_HEADER,
  ROW_FIXTURE_WINDOW_DAYS,
  dateRange,
  fixtureWindowValue,
  trimToLastDays,
  windowStart,
} from "@/lib/fixture-window";

const rows = (...dates: string[]) => dates.map((date, i) => ({ date, n: i }));

describe("dateRange", () => {
  it("returns the first and last date whatever the row order", () => {
    expect(dateRange(rows("2025-03-02", "2025-01-15", "2025-03-09"))).toEqual({
      start: "2025-01-15",
      end: "2025-03-09",
    });
  });

  it("is null for no rows", () => {
    expect(dateRange([])).toBeNull();
  });
});

describe("windowStart", () => {
  it("is the first day of a window of N calendar days ending on the given day", () => {
    expect(windowStart("2025-12-31", 1)).toBe("2025-12-31");
    expect(windowStart("2025-12-31", 28)).toBe("2025-12-04");
    expect(windowStart("2025-03-01", 2)).toBe("2025-02-28");
    expect(windowStart("2024-03-01", 2)).toBe("2024-02-29");
  });

  it("agrees with trimToLastDays, so a capture can ask the API for the window alone", () => {
    const input = rows("2025-12-03", "2025-12-04", "2025-12-31");
    const first = windowStart("2025-12-31", 28);
    expect(trimToLastDays(input, 28)).toEqual(input.filter((r) => r.date >= first));
  });

  it("rejects a length that is not a positive whole number", () => {
    expect(() => windowStart("2025-12-31", 0)).toThrow(RangeError);
    expect(() => windowStart("2025-12-31", 1.5)).toThrow(RangeError);
  });
});

describe("trimToLastDays", () => {
  it("keeps the last N calendar days counted back from the newest row, inclusive", () => {
    const input = rows("2025-12-29", "2025-12-30", "2025-12-31", "2025-12-31");
    expect(trimToLastDays(input, 2).map((r) => r.date)).toEqual([
      "2025-12-30",
      "2025-12-31",
      "2025-12-31",
    ]);
  });

  it("counts calendar days, so a gap in the data does not widen the window", () => {
    const input = rows("2025-12-01", "2025-12-20", "2025-12-31");
    expect(trimToLastDays(input, 30).map((r) => r.date)).toEqual(["2025-12-20", "2025-12-31"]);
  });

  it("crosses a month and a year boundary", () => {
    const input = rows("2024-12-31", "2025-01-01", "2025-01-02");
    expect(trimToLastDays(input, 3).map((r) => r.date)).toEqual([
      "2024-12-31",
      "2025-01-01",
      "2025-01-02",
    ]);
    expect(trimToLastDays(input, 2).map((r) => r.date)).toEqual(["2025-01-01", "2025-01-02"]);
  });

  it("keeps row order and duplicates", () => {
    const input = rows("2025-02-01", "2025-02-02", "2025-02-02");
    expect(trimToLastDays(input, 1)).toEqual([input[1], input[2]]);
  });

  it("returns every row when the data is shorter than the window", () => {
    const input = rows("2025-02-01", "2025-02-02");
    expect(trimToLastDays(input, 90)).toEqual(input);
  });

  it("is empty for no rows", () => {
    expect(trimToLastDays([], 90)).toEqual([]);
  });

  it("rejects a window that is not a positive whole number of days", () => {
    expect(() => trimToLastDays(rows("2025-02-01"), 0)).toThrow(RangeError);
    expect(() => trimToLastDays(rows("2025-02-01"), 1.5)).toThrow(RangeError);
  });
});

describe("fixtureWindowValue", () => {
  it("states the window as start/end dates", () => {
    expect(fixtureWindowValue(rows("2025-10-03", "2025-12-31"))).toBe("2025-10-03/2025-12-31");
  });

  it("is derived from the rows each time they change", () => {
    expect(fixtureWindowValue(rows("2025-01-01", "2025-01-31"))).toBe("2025-01-01/2025-01-31");
  });

  it("says unknown for no rows", () => {
    expect(fixtureWindowValue([])).toBe("none");
  });

  it("names the response header the routes set", () => {
    expect(FIXTURE_WINDOW_HEADER).toBe("X-Fixture-Window");
  });
});

describe("the regeneration scripts", () => {
  it("keep the same window length as the portal", () => {
    const py = readFileSync(
      resolve(process.cwd(), "scripts/regenerate_offline_fixtures.py"),
      "utf8",
    );
    const match = /^ROW_WINDOW_DAYS = (\d+)$/m.exec(py);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(ROW_FIXTURE_WINDOW_DAYS);
  });
});

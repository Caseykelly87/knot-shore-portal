import { describe, it, expect } from "vitest";
import {
  comparisonPeriodsFor,
  computeDashboardPeriods,
  computeDelta,
} from "@/lib/dashboard-periods";

/**
 * Business meaning of the dashboard comparisons:
 *
 * - Recent: the latest three complete months in the data window (shorter
 *   only when the window is too short to hold six complete months).
 * - PoP (period over period): the same number of months immediately
 *   before Recent. For Oct to Dec, Jul to Sep.
 * - YoY (year over year): the same calendar months one year before
 *   Recent. For Q4 2025, Q4 2024.
 *
 * A comparison is only reported when the data window covers the whole
 * comparison period; otherwise it is null and the card shows no delta.
 */

function monthsIn(period: { start: string; end: string }): number {
  const [sy, sm] = period.start.split("-").map(Number);
  const [ey, em] = period.end.split("-").map(Number);
  return (ey - sy) * 12 + (em - sm) + 1;
}

function dayBefore(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

function shiftYear(iso: string, years: number): string {
  return `${Number(iso.slice(0, 4)) + years}${iso.slice(4)}`;
}

describe("computeDashboardPeriods on the two-year canonical window", () => {
  const periods = computeDashboardPeriods("2024-01-01", "2025-12-31")!;

  it("measures the latest three complete months", () => {
    expect(periods.recent).toEqual({ start: "2025-10-01", end: "2025-12-31" });
  });

  it("compares them with the three months immediately before for PoP", () => {
    expect(periods.pop).toEqual({ start: "2025-07-01", end: "2025-09-30" });
  });

  it("compares them with the same months one year earlier for YoY", () => {
    expect(periods.yoy).toEqual({ start: "2024-10-01", end: "2024-12-31" });
  });

  it("never uses the same period for PoP and YoY", () => {
    expect(periods.pop).not.toEqual(periods.yoy);
  });
});

describe("computeDashboardPeriods invariants across window lengths", () => {
  const windows: Array<[string, string]> = [
    ["2024-01-01", "2025-12-31"],
    ["2024-07-01", "2025-12-31"],
    ["2023-01-01", "2026-12-31"],
    ["2024-01-01", "2025-03-31"],
    ["2024-03-01", "2025-08-31"],
  ];

  it.each(windows)("window %s to %s: PoP ends the day before Recent starts and has the same length", (s, e) => {
    const p = computeDashboardPeriods(s, e)!;
    expect(p.pop).not.toBeNull();
    expect(p.pop!.end).toBe(dayBefore(p.recent.start));
    expect(monthsIn(p.pop!)).toBe(monthsIn(p.recent));
  });

  it.each(windows)("window %s to %s: YoY is Recent's calendar months one year earlier", (s, e) => {
    const p = computeDashboardPeriods(s, e)!;
    expect(p.yoy).not.toBeNull();
    expect(p.yoy!.start).toBe(shiftYear(p.recent.start, -1));
    expect(monthsIn(p.yoy!)).toBe(monthsIn(p.recent));
    expect(p.yoy).not.toEqual(p.pop);
  });

  it("handles a leap-year February in the YoY period", () => {
    const p = computeDashboardPeriods("2023-12-01", "2025-02-28")!;
    expect(p.recent).toEqual({ start: "2024-12-01", end: "2025-02-28" });
    expect(p.yoy).toEqual({ start: "2023-12-01", end: "2024-02-29" });
  });
});

describe("computeDashboardPeriods when the window ends mid-month", () => {
  // December 2025 holds only 15 days of data. Comparing a half month
  // with full comparison months would bias both deltas low, so Recent
  // ends on the last complete month instead.
  const p = computeDashboardPeriods("2024-01-01", "2025-12-15")!;

  it("measures the latest three complete months", () => {
    expect(p.recent).toEqual({ start: "2025-09-01", end: "2025-11-30" });
  });

  it("compares them with the three months before for PoP", () => {
    expect(p.pop).toEqual({ start: "2025-06-01", end: "2025-08-31" });
  });

  it("compares them with the same months one year earlier for YoY", () => {
    expect(p.yoy).toEqual({ start: "2024-09-01", end: "2024-11-30" });
  });
});

describe("computeDashboardPeriods when no prior year is available", () => {
  it("reports PoP but no YoY for a single calendar year", () => {
    const p = computeDashboardPeriods("2024-01-01", "2024-12-31")!;
    expect(p.recent).toEqual({ start: "2024-10-01", end: "2024-12-31" });
    expect(p.pop).toEqual({ start: "2024-07-01", end: "2024-09-30" });
    expect(p.yoy).toBeNull();
  });

  it("reports no YoY when the window misses part of last year's months", () => {
    // 13 months: Recent is Nov 2024 to Jan 2025; a year earlier would
    // start in Nov 2023, before the data begins.
    const p = computeDashboardPeriods("2024-01-01", "2025-01-31")!;
    expect(p.recent).toEqual({ start: "2024-11-01", end: "2025-01-31" });
    expect(p.pop).toEqual({ start: "2024-08-01", end: "2024-10-31" });
    expect(p.yoy).toBeNull();
  });

  it("does not compare against a partial first month", () => {
    // Data starts mid-January 2024, so January 2024 is incomplete and
    // cannot stand in for last year's January.
    const p = computeDashboardPeriods("2024-01-15", "2025-03-31")!;
    expect(p.recent).toEqual({ start: "2025-01-01", end: "2025-03-31" });
    expect(p.yoy).toBeNull();
    expect(p.pop).toEqual({ start: "2024-10-01", end: "2024-12-31" });
  });

  it("shortens Recent so a short window still has a PoP", () => {
    const p = computeDashboardPeriods("2025-01-01", "2025-04-30")!;
    expect(p.recent).toEqual({ start: "2025-03-01", end: "2025-04-30" });
    expect(p.pop).toEqual({ start: "2025-01-01", end: "2025-02-28" });
    expect(p.yoy).toBeNull();
  });

  it("returns Recent only for a single-month window", () => {
    const p = computeDashboardPeriods("2025-12-01", "2025-12-31")!;
    expect(p.recent).toEqual({ start: "2025-12-01", end: "2025-12-31" });
    expect(p.pop).toBeNull();
    expect(p.yoy).toBeNull();
  });

  it("returns null when inputs are missing or reversed", () => {
    expect(computeDashboardPeriods(null, "2025-12-31")).toBeNull();
    expect(computeDashboardPeriods("2024-07-01", null)).toBeNull();
    expect(computeDashboardPeriods("2025-12-31", "2024-07-01")).toBeNull();
  });
});

describe("comparisonPeriodsFor a selected range", () => {
  it("gives the previous same-length range and the same months last year", () => {
    const c = comparisonPeriodsFor({ start: "2025-06-01", end: "2025-08-31" }, "2024-01-01");
    expect(c.pop).toEqual({ start: "2025-03-01", end: "2025-05-31" });
    expect(c.yoy).toEqual({ start: "2024-06-01", end: "2024-08-31" });
  });

  it("treats a full calendar year as a case where PoP and YoY coincide by definition", () => {
    const c = comparisonPeriodsFor({ start: "2025-01-01", end: "2025-12-31" }, "2024-01-01");
    expect(c.pop).toEqual({ start: "2024-01-01", end: "2024-12-31" });
    expect(c.yoy).toEqual(c.pop);
  });

  it("returns null for comparisons that start before the data", () => {
    const c = comparisonPeriodsFor({ start: "2024-02-01", end: "2024-04-30" }, "2024-01-01");
    expect(c.pop).toBeNull();
    expect(c.yoy).toBeNull();
  });
});

describe("computeDelta", () => {
  it("returns the proportional change from baseline to recent", () => {
    expect(computeDelta(110, 100)).toBeCloseTo(0.1, 5);
    expect(computeDelta(80, 100)).toBeCloseTo(-0.2, 5);
  });

  it("returns null when baseline is missing or zero", () => {
    expect(computeDelta(100, null)).toBeNull();
    expect(computeDelta(100, 0)).toBeNull();
  });

  it("returns zero when recent equals baseline", () => {
    expect(computeDelta(100, 100)).toBe(0);
  });
});

describe("computeDashboardPeriods on a live window past the frozen data", () => {
  // The live window starts with the frozen data and grows by a day per
  // pipeline run, so the periods move with its end date.
  it("uses the latest complete months when the window ends mid-month", () => {
    expect(computeDashboardPeriods("2024-01-01", "2026-12-01")).toEqual({
      recent: { start: "2026-09-01", end: "2026-11-30" },
      pop: { start: "2026-06-01", end: "2026-08-31" },
      yoy: { start: "2025-09-01", end: "2025-11-30" },
    });
  });

  it("moves into the new month once its last day is loaded", () => {
    expect(computeDashboardPeriods("2024-01-01", "2026-12-31")?.recent).toEqual({
      start: "2026-10-01",
      end: "2026-12-31",
    });
  });
});

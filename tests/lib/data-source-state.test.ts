import { describe, it, expect } from "vitest";
import { chicagoToday, freshnessFromApi, summaryFreshness } from "@/lib/data-source-state";

const block = (over: Record<string, unknown> = {}) => ({
  source: "database",
  reason: null,
  data_through: "2026-11-30",
  last_run: null,
  stale: false,
  as_of: "2026-12-01T12:00:00+00:00",
  ...over,
});

describe("chicagoToday", () => {
  it("is the calendar date in America/Chicago, not UTC", () => {
    expect(chicagoToday(new Date("2026-12-02T05:00:00Z"))).toBe("2026-12-01");
    expect(chicagoToday(new Date("2026-12-02T07:00:00Z"))).toBe("2026-12-02");
    expect(chicagoToday(new Date("2026-07-01T04:30:00Z"))).toBe("2026-06-30");
  });
});

describe("freshnessFromApi stale flag", () => {
  // Pages stay cached between pipeline runs, so staleness is judged when
  // the page is rendered, against that day's date, not taken from the
  // API's answer at the time the data was fetched.
  it("is stale when the data is more than two days behind the Chicago date", () => {
    expect(freshnessFromApi(block({ data_through: "2026-11-29" }), "2026-12-02").stale).toBe(true);
  });

  it("is not stale at exactly two days behind", () => {
    expect(freshnessFromApi(block({ data_through: "2026-11-30" }), "2026-12-02").stale).toBe(false);
  });

  it("becomes stale later from the same cached answer", () => {
    const cached = block({ data_through: "2026-12-01" });
    expect(freshnessFromApi(cached, "2026-12-02").stale).toBe(false);
    expect(freshnessFromApi(cached, "2026-12-04").stale).toBe(true);
  });

  it("keeps the API's own stale flag", () => {
    expect(freshnessFromApi(block({ stale: true }), "2026-12-01").stale).toBe(true);
  });

  it("does not mark the API's frozen files stale by their age: a demo API has no database", () => {
    expect(
      freshnessFromApi(block({ source: "fixture", data_through: "2025-12-31", stale: false }), "2026-12-02").stale,
    ).toBe(false);
  });

  it("marks the API's files stale when the API says its configured database is not serving", () => {
    expect(
      freshnessFromApi(
        block({ source: "fixture", reason: "unreachable", data_through: "2025-12-31", stale: true }),
        "2026-12-02",
      ).stale,
    ).toBe(true);
  });
});

describe("summaryFreshness", () => {
  const freshness = {
    source: "database",
    reason: null,
    data_through: "2026-12-01",
    last_run: null,
    stale: false,
    as_of: "2026-12-02T12:00:00+00:00",
  };

  it("reads the freshness block and which part of the API answered", () => {
    for (const servedFrom of ["mart", "landing", "fixture"] as const) {
      const page = summaryFreshness({ freshness, served_from: servedFrom }, "2026-12-02");
      expect(page).toEqual({
        source: "database",
        dataThrough: "2026-12-01",
        stale: false,
        portalReason: null,
        servedFrom,
      });
    }
  });

  it("has no served_from when the API sends none or one it does not know", () => {
    expect(summaryFreshness({ freshness }, "2026-12-02").servedFrom).toBeUndefined();
    expect(summaryFreshness({ freshness, served_from: "cache" }, "2026-12-02").servedFrom).toBeUndefined();
  });
});

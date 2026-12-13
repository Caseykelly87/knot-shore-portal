import { describe, it, expect } from "vitest";
import { flagRate, offlineCopyOf, queryExceptionsSnapshot, toExceptionRow, withAllFlags, type ExceptionsBody } from "@/lib/exceptions-data";
import { EXCEPTIONS_PAGE_SIZE } from "@/lib/exceptions-query";

type Item = ExceptionsBody["items"][number];

function item(date: string, storeId: number, ruleId: string, severity: string): Item {
  return {
    date,
    store_id: storeId,
    store_name: `Store name ${storeId}`,
    rule_id: ruleId,
    actual_value: 1,
    expected_low: 2,
    expected_high: 3,
    distance_from_band: 1,
    severity_score: 0.5,
    severity_level: severity,
  };
}

/**
 * A snapshot as the API exports it: newest first (date descending, then
 * store, then rule), counts and filter values over the whole window.
 */
const ITEMS: Item[] = [
  item("2025-03-31", 2, "labor_pct_band", "critical"),
  item("2025-03-31", 3, "revenue_band", "info"),
  item("2025-02-14", 1, "revenue_band", "warning"),
  item("2025-02-01", 2, "yoy_comp", "info"),
  item("2025-01-15", 1, "labor_pct_band", "warning"),
  item("2025-01-02", 3, "labor_pct_band", "critical"),
];

function snapshot(over: Partial<ExceptionsBody> = {}): ExceptionsBody {
  return {
    window: { start: "2025-01-02", end: "2025-03-31" },
    total: ITEMS.length,
    returned: ITEMS.length,
    truncated: false,
    severity_counts: { critical: 2, warning: 2, info: 2 },
    rule_ids: ["labor_pct_band", "revenue_band", "yoy_comp"],
    store_ids: [1, 2, 3],
    store_days: 270,
    items: ITEMS,
    ...over,
  };
}

const keys = (body: ExceptionsBody) => body.items.map((i) => `${i.date}/${i.store_id}/${i.rule_id}`);

describe("queryExceptionsSnapshot (offline and fallback answers)", () => {
  it("answers the default view with the snapshot's own page and counts", () => {
    const body = queryExceptionsSnapshot(snapshot(), { page: 1 });
    expect(body).toEqual({ ...snapshot(), returned: ITEMS.length, truncated: false });
  });

  it("filters by severity, rule and store together, keeping the API's newest-first order", () => {
    const body = queryExceptionsSnapshot(snapshot(), { page: 1, ruleId: "labor_pct_band", severity: "critical" });
    expect(keys(body)).toEqual(["2025-03-31/2/labor_pct_band", "2025-01-02/3/labor_pct_band"]);
    expect(body.total).toBe(2);
    expect(body.returned).toBe(2);
    expect(body.truncated).toBe(false);

    expect(keys(queryExceptionsSnapshot(snapshot(), { page: 1, storeId: 1 }))).toEqual([
      "2025-02-14/1/revenue_band",
      "2025-01-15/1/labor_pct_band",
    ]);
  });

  it("keeps the window's counts and filter values when severity, rule or store narrow the rows", () => {
    const body = queryExceptionsSnapshot(snapshot(), { page: 1, storeId: 1, severity: "warning" });
    expect(body.severity_counts).toEqual({ critical: 2, warning: 2, info: 2 });
    expect(body.rule_ids).toEqual(["labor_pct_band", "revenue_band", "yoy_comp"]);
    expect(body.store_ids).toEqual([1, 2, 3]);
    expect(body.store_days).toBe(270);
  });

  it("answers an empty page, not an error, for a rule or store the data does not have", () => {
    for (const query of [{ page: 1, ruleId: "no_such_rule" }, { page: 1, storeId: 99 }]) {
      const body = queryExceptionsSnapshot(snapshot(), query);
      expect(body.items).toEqual([]);
      expect(body.total).toBe(0);
      expect(body.severity_counts).toEqual({ critical: 2, warning: 2, info: 2 });
    }
  });

  it("treats a date range as the window: inclusive bounds, counts over the range, no store-days", () => {
    const body = queryExceptionsSnapshot(snapshot(), { page: 1, dateFrom: "2025-01-15", dateTo: "2025-02-14" });
    expect(keys(body)).toEqual([
      "2025-02-14/1/revenue_band",
      "2025-02-01/2/yoy_comp",
      "2025-01-15/1/labor_pct_band",
    ]);
    expect(body.severity_counts).toEqual({ critical: 0, warning: 2, info: 1 });
    expect(body.rule_ids).toEqual(["labor_pct_band", "revenue_band", "yoy_comp"]);
    expect(body.store_ids).toEqual([1, 2]);
    expect(body.window).toEqual({ start: "2025-01-15", end: "2025-02-14" });
    // The snapshot has no store rows to count over an arbitrary range.
    expect(body.store_days).toBeNull();
  });

  it("has no window when the range holds no flags", () => {
    const body = queryExceptionsSnapshot(snapshot(), { page: 1, dateFrom: "2026-01-01" });
    expect(body.window).toBeNull();
    expect(body.total).toBe(0);
    expect(body.rule_ids).toEqual([]);
  });

  it("pages the matching rows and says when more remain", () => {
    const many = Array.from({ length: EXCEPTIONS_PAGE_SIZE * 2 + 5 }, (_, i) =>
      item(`2024-${String(12 - Math.floor(i / 28)).padStart(2, "0")}-${String(28 - (i % 28)).padStart(2, "0")}`, 1, "revenue_band", "info"),
    );
    const snap = snapshot({ items: many, total: many.length, returned: many.length });

    const page2 = queryExceptionsSnapshot(snap, { page: 2 });
    expect(page2.items).toEqual(many.slice(EXCEPTIONS_PAGE_SIZE, EXCEPTIONS_PAGE_SIZE * 2));
    expect(page2.total).toBe(many.length);
    expect(page2.truncated).toBe(true);

    const page3 = queryExceptionsSnapshot(snap, { page: 3 });
    expect(page3.returned).toBe(5);
    expect(page3.truncated).toBe(false);

    const past = queryExceptionsSnapshot(snap, { page: 9 });
    expect(past.items).toEqual([]);
    expect(past.total).toBe(many.length);
  });
});

describe("toExceptionRow", () => {
  it("carries the flag's values and describes it in its rule's unit", () => {
    const row = toExceptionRow({
      ...item("2025-12-01", 1, "labor_pct_band", "critical"),
      actual_value: 0.18,
      expected_low: 0.08,
      expected_high: 0.13,
    });
    expect(row).toMatchObject({
      date: "2025-12-01",
      storeId: 1,
      storeName: "Store name 1",
      ruleId: "labor_pct_band",
      severity: "critical",
      description: "Actual 18.0% (expected 8.0% to 13.0%)",
    });
  });

  it("names a store the API sent no name for by its id", () => {
    expect(toExceptionRow({ ...item("2025-12-01", 7, "yoy_comp", "info"), store_name: null }).storeName).toBe("Store 7");
  });
});

describe("flagRate", () => {
  it("divides the flags by the store-days the API counted", () => {
    expect(flagRate(1289, 16081)).toEqual({ storeDays: 16081, per100: (1289 / 16081) * 100 });
  });

  it("does not multiply days by stores: a store that opened late counts only its open days", () => {
    // Two stores over 10 days, one open for 5 of them: 15 store-days, not 20.
    expect(flagRate(3, 15)?.per100).toBe(20);
  });

  it("has nothing to measure without flags or store-days", () => {
    expect(flagRate(0, 100)).toBeNull();
    expect(flagRate(5, 0)).toBeNull();
    expect(flagRate(5, null)).toBeNull();
    expect(flagRate(5, undefined)).toBeNull();
  });
});

describe("withAllFlags and offlineCopyOf", () => {
  const NAMES = new Map([[1, "Store name 1"], [2, "Store name 2"], [3, "Store name 3"]]);
  const flagsOf = (items: Item[]) => ({ total: items.length, items: items.map(({ store_name: _name, ...rest }) => rest) });
  const newest = snapshot({ items: ITEMS.slice(0, 4), returned: 4, truncated: true });

  it("puts every flag of the window in, named and newest first, when the flag file holds the snapshot's total", () => {
    const copy = withAllFlags(newest, flagsOf([...ITEMS].reverse()), NAMES);
    expect(keys(copy)).toEqual(keys(snapshot()));
    expect(copy.items.map((i) => i.store_name)).toEqual(ITEMS.map((i) => i.store_name));
    expect(copy.truncated).toBe(false);
    expect(offlineCopyOf(copy, { page: 1 })).toEqual({ start: "2025-01-02", end: "2025-03-31", held: 6, of: 6, range: "inside" });
  });

  it("keeps the snapshot when the flag file holds a different number of flags", () => {
    expect(withAllFlags(newest, flagsOf(ITEMS.slice(0, 5)), NAMES)).toBe(newest);
  });

  it("dates a copy of only the newest flags from its oldest flag", () => {
    expect(offlineCopyOf(newest, { page: 1 })).toEqual({ start: "2025-02-01", end: "2025-03-31", held: 4, of: 6, range: "inside" });
    expect(offlineCopyOf(newest, { page: 1, dateFrom: "2025-01-01" })?.range).toBe("partly-outside");
    expect(offlineCopyOf(newest, { page: 1, dateTo: "2025-01-31" })?.range).toBe("outside");
  });

  it("places a range against the copy's dates", () => {
    const copy = snapshot();
    expect(offlineCopyOf(copy, { page: 1, dateFrom: "2025-02-01", dateTo: "2025-03-31" })?.range).toBe("inside");
    expect(offlineCopyOf(copy, { page: 1, dateFrom: "2025-03-01", dateTo: "2025-04-30" })?.range).toBe("partly-outside");
    expect(offlineCopyOf(copy, { page: 1, dateFrom: "2025-04-01" })?.range).toBe("outside");
    expect(offlineCopyOf(copy, { page: 1, dateTo: "2024-12-31" })?.range).toBe("outside");
  });

  it("has nothing to describe for a copy without a window", () => {
    expect(offlineCopyOf(snapshot({ window: null }), { page: 1 })).toBeNull();
  });
});

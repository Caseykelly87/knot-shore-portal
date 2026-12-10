import { describe, it, expect } from "vitest";
import {
  EXCEPTIONS_PAGE_SIZE,
  MAX_EXCEPTIONS_PAGE,
  exceptionsApiPath,
  exceptionsHref,
  parseExceptionsQuery,
  type ExceptionsQuery,
} from "@/lib/exceptions-query";

/**
 * The /exceptions URL is the page's state: filters and the page number
 * are read from it on the server, sent to the API as its query
 * parameters, and written back into links. The API answers 422 to an
 * unknown severity or a malformed date or number, which the portal
 * would treat as an upstream failure, so anything the API would reject
 * is dropped here instead of being sent.
 */

const DEFAULT: ExceptionsQuery = { page: 1 };

describe("parseExceptionsQuery", () => {
  it("reads no filters and the first page from an empty URL", () => {
    expect(parseExceptionsQuery({})).toEqual(DEFAULT);
  });

  it("reads every filter and the page", () => {
    expect(
      parseExceptionsQuery({
        severity: "critical",
        rule: "gross_margin_band",
        store: "12",
        from: "2025-01-01",
        to: "2025-03-31",
        page: "3",
      }),
    ).toEqual({
      severity: "critical",
      ruleId: "gross_margin_band",
      storeId: 12,
      dateFrom: "2025-01-01",
      dateTo: "2025-03-31",
      page: 3,
    });
  });

  it("reads the same from URLSearchParams as from Next's searchParams object", () => {
    const url = new URLSearchParams("severity=info&store=4&page=2");
    expect(parseExceptionsQuery(url)).toEqual(parseExceptionsQuery({ severity: "info", store: "4", page: "2" }));
  });

  it("takes the first value of a repeated parameter", () => {
    expect(parseExceptionsQuery({ severity: ["warning", "info"] }).severity).toBe("warning");
  });

  it.each(["urgent", "Critical", "critical,warning", ""])("drops the severity %j, which the API would reject", (severity) => {
    expect(parseExceptionsQuery({ severity }).severity).toBeUndefined();
  });

  it.each(["0", "7", "2147483647"])("keeps the store id %s: an unknown store is an empty page, not an error", (store) => {
    expect(parseExceptionsQuery({ store }).storeId).toBe(Number(store));
  });

  it.each(["abc", "-1", "1.5", "2147483648", "12abc", ""])("drops the store id %j", (store) => {
    expect(parseExceptionsQuery({ store }).storeId).toBeUndefined();
  });

  it("keeps a rule id the portal does not know: the API answers an empty page for it", () => {
    expect(parseExceptionsQuery({ rule: "new_rule_2027" }).ruleId).toBe("new_rule_2027");
  });

  it.each(["Revenue Band", "x".repeat(65), "rule;drop", ""])("drops the malformed rule id %j", (rule) => {
    expect(parseExceptionsQuery({ rule }).ruleId).toBeUndefined();
  });

  it.each(["2025-02-30", "2025-13-01", "20250101", "yesterday"])("drops the date %j", (from) => {
    expect(parseExceptionsQuery({ from, to: from }).dateFrom).toBeUndefined();
    expect(parseExceptionsQuery({ from, to: from }).dateTo).toBeUndefined();
  });

  it("drops an end date before the start date, which the API would reject", () => {
    expect(parseExceptionsQuery({ from: "2025-06-01", to: "2025-05-31" })).toEqual({
      dateFrom: "2025-06-01",
      page: 1,
    });
  });

  it.each([
    ["0", 1],
    ["-2", 1],
    ["abc", 1],
    ["2.5", 1],
    [String(MAX_EXCEPTIONS_PAGE + 1), MAX_EXCEPTIONS_PAGE],
  ])("reads page %j as %i", (page, expected) => {
    expect(parseExceptionsQuery({ page }).page).toBe(expected);
  });

  it("stops at the last page whose offset the API accepts (100,000)", () => {
    expect((MAX_EXCEPTIONS_PAGE - 1) * EXCEPTIONS_PAGE_SIZE).toBeLessThanOrEqual(100_000);
    expect(MAX_EXCEPTIONS_PAGE * EXCEPTIONS_PAGE_SIZE).toBeGreaterThan(100_000);
  });
});

describe("exceptionsApiPath", () => {
  it("asks for the first page of every flag by default", () => {
    expect(exceptionsApiPath(DEFAULT)).toBe(`/summary/exceptions?limit=${EXCEPTIONS_PAGE_SIZE}&offset=0`);
  });

  it("sends each filter under the API's own parameter name, in a fixed order", () => {
    expect(
      exceptionsApiPath({
        page: 3,
        ruleId: "yoy_comp",
        storeId: 0,
        severity: "info",
        dateTo: "2025-03-31",
        dateFrom: "2025-01-01",
      }),
    ).toBe(
      `/summary/exceptions?limit=${EXCEPTIONS_PAGE_SIZE}&offset=${2 * EXCEPTIONS_PAGE_SIZE}` +
        "&start_date=2025-01-01&end_date=2025-03-31&severity=info&rule_id=yoy_comp&store_id=0",
    );
  });

  it("gives one path per distinct view, so each is cached once", () => {
    const a = parseExceptionsQuery({ store: "3", severity: "warning" });
    const b = parseExceptionsQuery(new URLSearchParams("severity=warning&store=3"));
    expect(exceptionsApiPath(a)).toBe(exceptionsApiPath(b));
  });
});

describe("exceptionsHref", () => {
  it("is the bare path for the default view", () => {
    expect(exceptionsHref(DEFAULT)).toBe("/exceptions");
  });

  it("writes the filters back under the page's own names and leaves page 1 out", () => {
    expect(exceptionsHref({ page: 1, severity: "critical", storeId: 3 })).toBe("/exceptions?severity=critical&store=3");
  });

  it("round-trips through parseExceptionsQuery", () => {
    const q: ExceptionsQuery = {
      page: 4,
      severity: "warning",
      ruleId: "revenue_band",
      storeId: 9,
      dateFrom: "2024-02-01",
      dateTo: "2024-02-29",
    };
    const href = exceptionsHref(q);
    expect(parseExceptionsQuery(new URLSearchParams(href.split("?")[1]))).toEqual(q);
  });
});

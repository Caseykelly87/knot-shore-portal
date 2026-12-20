import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { queryOfflineRows, MAX_PAGE_SIZE } from "@/lib/offline-query";
import { RULE_CATALOG, RULE_IDS } from "@/lib/rule-catalog";

const rows = [
  { date: "2025-01-01", store_id: 1, department_id: 1, rule_id: "revenue_band", severity_level: "info" },
  { date: "2025-01-01", store_id: 2, department_id: 2, rule_id: "yoy_comp", severity_level: "warning" },
  { date: "2025-01-02", store_id: 1, department_id: 2, rule_id: "revenue_band", severity_level: "critical" },
  { date: "2025-01-03", store_id: 2, department_id: 1, rule_id: "yoy_comp", severity_level: "info" },
  { date: "2025-01-03", store_id: 2, department_id: 1, rule_id: "yoy_comp", severity_level: "info" },
];
const q = (s: string) => new URLSearchParams(s);
const ALL = { departmentId: true, severityLevel: true, ruleId: true };

describe("queryOfflineRows", () => {
  it("returns the API envelope with default paging", () => {
    const r = queryOfflineRows(rows, q(""));
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ total: 5, limit: 50, offset: 0, items: rows });
  });

  it("pages with limit and offset and reports the unpaged total", () => {
    const r = queryOfflineRows(rows, q("limit=2&offset=1"));
    expect(r.body).toEqual({ total: 5, limit: 2, offset: 1, items: rows.slice(1, 3) });
  });

  it("returns an empty page past the end", () => {
    const r = queryOfflineRows(rows, q("offset=50"));
    expect(r.body).toEqual({ total: 5, limit: 50, offset: 50, items: [] });
  });

  it("treats both date bounds as inclusive", () => {
    const r = queryOfflineRows(rows, q("start_date=2025-01-02&end_date=2025-01-02"));
    expect((r.body as { items: unknown[] }).items).toEqual([rows[2]]);
  });

  it("filters by store_id, department_id, severity_level and rule_id together", () => {
    const r = queryOfflineRows(
      rows,
      q("store_id=2&department_id=1&severity_level=info&rule_id=yoy_comp"),
      ALL,
    );
    expect((r.body as { total: number }).total).toBe(2);
  });

  it("keeps exact duplicate rows, as the API does", () => {
    const r = queryOfflineRows(rows, q("start_date=2025-01-03"));
    expect((r.body as { items: unknown[] }).items).toHaveLength(2);
  });

  it("ignores filters a route does not accept and unknown parameters", () => {
    const r = queryOfflineRows(rows, q("department_id=2&severity_level=bogus&colour=red"));
    expect((r.body as { total: number }).total).toBe(5);
  });

  it("uses the last value when a parameter repeats", () => {
    const r = queryOfflineRows(rows, q("store_id=1&store_id=2"));
    expect((r.body as { total: number }).total).toBe(3);
  });

  it(`rejects a limit above ${MAX_PAGE_SIZE}, as the API does`, () => {
    expect(queryOfflineRows(rows, q(`limit=${MAX_PAGE_SIZE + 1}`)).status).toBe(422);
    expect(queryOfflineRows(rows, q(`limit=${MAX_PAGE_SIZE}`)).status).toBe(200);
  });

  it.each([
    "limit=0",
    "limit=abc",
    "offset=-1",
    "offset=100001",
    "store_id=0",
    "start_date=2025-13-01",
    "end_date=2025-02-30",
    "end_date=yesterday",
    "department_id=0",
    "severity_level=fatal",
    "rule_id=nope",
  ])("answers %s with a 422 listing the field", (query) => {
    const r = queryOfflineRows(rows, q(query), ALL);
    expect(r.status).toBe(422);
    const detail = (r.body as { detail: { loc: string[] }[] }).detail;
    expect(detail[0].loc[0]).toBe("query");
    expect(query.startsWith(detail[0].loc[1])).toBe(true);
  });

  it.each(["store_id=9", "department_id=11", "store_id=123456"])(
    "answers an unknown id (%s) with an empty page, as the API does",
    (query) => {
      const r = queryOfflineRows(rows, q(query), ALL);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ total: 0, items: [] });
    },
  );

  it("accepts every rule id in the rule catalog and names them in the 422", () => {
    for (const id of Object.keys(RULE_CATALOG)) {
      expect(queryOfflineRows(rows, q(`rule_id=${id}`), ALL).status).toBe(200);
    }
    const r = queryOfflineRows(rows, q("rule_id=nope"), ALL);
    const detail = (r.body as { detail: { msg: string }[] }).detail;
    expect(detail[0].msg).toBe(`must be one of ${RULE_IDS.join(", ")}`);
  });

  it("takes its rule ids from the rule catalog, not from a list of its own", () => {
    const source = readFileSync(join(process.cwd(), "lib", "offline-query.ts"), "utf8");
    expect(source).toMatch(/import \{[^}]*\bRULE_IDS\b[^}]*\} from "@\/lib\/rule-catalog";/);
    for (const id of Object.keys(RULE_CATALOG)) {
      expect(source).not.toContain(`"${id}"`);
    }
  });

  it("answers an inverted date range with the API's 400", () => {
    const r = queryOfflineRows(rows, q("start_date=2025-02-01&end_date=2025-01-01"));
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ detail: "start_date must be on or before end_date." });
  });
});

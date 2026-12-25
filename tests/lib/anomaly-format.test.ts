import { describe, it, expect } from "vitest";

import { describeAnomaly, formatRuleBand, formatRuleValue, formatSeverityScore } from "@/lib/anomaly-format";

/**
 * Every anomaly the detection layer emits carries actual_value,
 * expected_low and expected_high in the unit of the metric its rule
 * checks. The rendered description is what an operator reads on
 * /exceptions and on the store drilldown, so each rule gets one test
 * that pins the exact string for a realistic row taken from (or shaped
 * like) the canonical anomaly flags.
 */

interface Row {
  rule_id: string;
  actual_value: number;
  expected_low: number;
  expected_high: number;
  severity_score: number;
}

function row(rule_id: string, actual: number, low: number, high: number, score = 1): Row {
  return {
    rule_id,
    actual_value: actual,
    expected_low: low,
    expected_high: high,
    severity_score: score,
  };
}

describe("describeAnomaly", () => {
  it("revenue_band: daily sales in whole dollars", () => {
    expect(describeAnomaly(row("revenue_band", 21_480.4, 19_200, 76_800))).toBe(
      "Actual $21,480 (expected $19,200 to $76,800)",
    );
  });

  it("avg_ticket_band: basket size in dollars and cents", () => {
    expect(describeAnomaly(row("avg_ticket_band", 47.126, 30.4, 45.6))).toBe(
      "Actual $47.13 (expected $30.40 to $45.60)",
    );
  });

  it("labor_pct_band: labor cost as a percent of sales", () => {
    expect(describeAnomaly(row("labor_pct_band", 0.18, 0.055, 0.155))).toBe(
      "Actual 18.0% (expected 5.5% to 15.5%)",
    );
  });

  it("transactions_band: a whole number of transactions", () => {
    expect(describeAnomaly(row("transactions_band", 2512, 945.3125, 2492.1875))).toBe(
      "Actual 2,512 (expected 945 to 2,492)",
    );
  });

  it("yoy_comp: a sales ratio against the same day last year", () => {
    expect(describeAnomaly(row("yoy_comp", 1.426564, 0.55, 1.4))).toBe(
      "Actual 1.43x (expected 0.55x to 1.40x)",
    );
  });

  it("revenue_zscore_28d: dollars against the rolling baseline, with the z magnitude", () => {
    expect(
      describeAnomaly(row("revenue_zscore_28d", 49_317.28, 60_298.34, 60_298.34, 2.5389)),
    ).toBe("Actual $49,317 (2.54σ from 28-day baseline $60,298)");
  });

  it("gross_margin_band: the store-day's most extreme department margin, including negatives", () => {
    // The ETL emits one flag per store-day carrying the department
    // furthest outside its band; the flag does not say which department.
    expect(describeAnomaly(row("gross_margin_band", -0.1618, 0.15, 0.62))).toBe(
      "Most extreme department margin -16.2% (expected 15.0% to 62.0%)",
    );
  });

  it("department_coverage: a count of department rows against the expected ten", () => {
    expect(describeAnomaly(row("department_coverage", 9, 10, 10))).toBe(
      "9 department rows (expected 10)",
    );
  });

  it("department_reconciliation: department sales sum against the store total, in dollars", () => {
    expect(describeAnomaly(row("department_reconciliation", 52_060.34, 47_536.56, 47_536.56))).toBe(
      "Department sum $52,060 (store total $47,537)",
    );
  });

  it("an unknown rule renders plain numbers rather than guessing dollars", () => {
    expect(describeAnomaly(row("some_new_rule", 3.14159, 1, 2))).toBe(
      "Actual 3.14 (expected 1 to 2)",
    );
  });
});

describe("formatRuleValue, formatRuleBand and formatSeverityScore", () => {
  it("formats a value with the rule's unit, as the sentence does", () => {
    expect(formatRuleValue("department_reconciliation", 110127.87)).toBe("$110,128");
    expect(formatRuleValue("department_reconciliation", 198.1200000000099)).toBe("$198");
    expect(formatRuleValue("labor_pct_band", 0.4123)).toBe("41.2%");
    expect(formatRuleValue("no_such_rule", 3.14159)).toBe("3.14");
  });

  it("shows a band whose ends are equal as one value, and two ends otherwise", () => {
    expect(formatRuleBand("department_reconciliation", 110325.99, 110325.99)).toBe("$110,326");
    expect(formatRuleBand("revenue_band", 2000, 3000)).toBe("$2,000 to $3,000");
  });

  it("rounds a severity score to two places", () => {
    expect(formatSeverityScore(1.234567)).toBe("1.23");
    expect(formatSeverityScore(2)).toBe("2.00");
  });
});

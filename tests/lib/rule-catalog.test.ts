import { describe, it, expect } from "vitest";

import anomaliesFixture from "@/fixtures/anomalies.json";
import detectionQualityFixture from "@/fixtures/insights-detection-quality.json";
import { RULE_CATALOG, RULE_IDS, ruleLabel } from "@/lib/rule-catalog";

/**
 * The rule ids the API accepts on GET /anomalies?rule_id=, copied from
 * RuleLiteral in economic-data-api app/api/routes/anomalies.py at
 * bbfedb5. That list is itself pinned to the ETL's RULE_IDS. If the
 * upstream list changes, this copy and the catalog change together.
 */
const API_ACCEPTED_RULE_IDS = [
  "revenue_band",
  "labor_pct_band",
  "avg_ticket_band",
  "transactions_band",
  "yoy_comp",
  "revenue_zscore_28d",
  "department_coverage",
  "gross_margin_band",
  "department_reconciliation",
];

describe("rule catalog", () => {
  it("has exactly the rule ids the API accepts", () => {
    expect([...RULE_IDS].sort()).toEqual([...API_ACCEPTED_RULE_IDS].sort());
  });

  it("knows every rule id in the bundled anomaly flags", () => {
    const inFlags = Array.from(new Set(anomaliesFixture.items.map((i) => i.rule_id)));
    expect(inFlags.filter((id) => !RULE_IDS.includes(id as never))).toEqual([]);
  });

  it("knows every rule the detection-quality report names", () => {
    const named = [
      ...detectionQualityFixture.scope.scored_rule_ids,
      ...detectionQualityFixture.scope.unscored_rule_ids,
    ];
    expect([...named].sort()).toEqual([...RULE_IDS].sort());
  });

  it("gives every rule a label and a description", () => {
    for (const id of RULE_IDS) {
      expect(RULE_CATALOG[id].label.length).toBeGreaterThan(0);
      expect(RULE_CATALOG[id].description.length).toBeGreaterThan(0);
    }
  });

  it("shows an unknown rule id as is rather than inventing a label", () => {
    expect(ruleLabel("gross_margin_band")).toBe("Gross margin band");
    expect(ruleLabel("some_new_rule")).toBe("some_new_rule");
  });
});

/**
 * The one place in the portal that knows about detection rules: their
 * ids, display labels, value units, grain and a plain description of
 * what each checks. The ids match the ETL's RULE_IDS and the list the
 * API accepts on /anomalies?rule_id=; tests/lib/rule-catalog.test.ts
 * checks both, and checks that every rule id in the bundled flags is
 * here. Band values are deliberately absent: they are derived in the
 * ETL and every flag row carries its own expected_low and expected_high.
 */

export type RuleUnit =
  | "dollars"
  | "dollars_cents"
  | "percent"
  | "count"
  | "ratio"
  | "zscore_dollars"
  | "department_rows"
  | "reconciliation_dollars";

export interface RuleInfo {
  label: string;
  unit: RuleUnit;
  grain: "store_day" | "department";
  description: string;
}

export const RULE_CATALOG = {
  revenue_band: {
    label: "Revenue band",
    unit: "dollars",
    grain: "store_day",
    description: "Daily sales, as a ratio of the store's base daily revenue, fall outside the band.",
  },
  labor_pct_band: {
    label: "Labor cost band",
    unit: "percent",
    grain: "store_day",
    description: "Labor cost as a share of sales falls outside the band for the store's profile.",
  },
  avg_ticket_band: {
    label: "Average ticket band",
    unit: "dollars_cents",
    grain: "store_day",
    description: "Average basket size falls outside the band for the store's profile.",
  },
  transactions_band: {
    label: "Transactions band",
    unit: "count",
    grain: "store_day",
    description: "Transaction count, against the store's expected count, falls outside the band.",
  },
  yoy_comp: {
    label: "Year-over-year comp",
    unit: "ratio",
    grain: "store_day",
    description: "Sales divided by sales on the same weekday 364 days earlier fall outside the band.",
  },
  revenue_zscore_28d: {
    label: "Revenue z-score (28 days)",
    unit: "zscore_dollars",
    grain: "store_day",
    description: "Sales sit too many standard deviations from the store's previous 28 days.",
  },
  department_coverage: {
    label: "Department coverage",
    unit: "department_rows",
    grain: "department",
    description: "A store-day does not have exactly 10 department rows, or repeats a department.",
  },
  gross_margin_band: {
    label: "Gross margin band",
    unit: "percent",
    grain: "department",
    description:
      "A department's gross margin falls outside its band; promoted departments are held to a wider band than regular ones.",
  },
  department_reconciliation: {
    label: "Department reconciliation",
    unit: "reconciliation_dollars",
    grain: "department",
    description: "Department net sales do not add up to the store's total sales, within $1.",
  },
} as const satisfies Record<string, RuleInfo>;

export type RuleId = keyof typeof RULE_CATALOG;

export const RULE_IDS = Object.keys(RULE_CATALOG) as RuleId[];

export function ruleInfo(ruleId: string): RuleInfo | undefined {
  return Object.prototype.hasOwnProperty.call(RULE_CATALOG, ruleId)
    ? RULE_CATALOG[ruleId as RuleId]
    : undefined;
}

/** Display label for a rule id; an unknown id is shown as is. */
export function ruleLabel(ruleId: string): string {
  return ruleInfo(ruleId)?.label ?? ruleId;
}

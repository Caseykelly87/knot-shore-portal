/**
 * Human-readable descriptions for anomaly flags.
 *
 * The API returns actual_value, expected_low and expected_high as bare
 * numbers; their unit depends on the metric the rule checks. This module
 * is the single place that maps a rule_id to that unit and turns a flag
 * into the sentence shown on /exceptions and on the store drilldown.
 *
 * Units follow the ETL's config/detection_rules.yaml and src/detect_rules.py:
 * - revenue_band, revenue_zscore_28d: daily sales in dollars
 * - avg_ticket_band: basket size in dollars and cents
 * - labor_pct_band, gross_margin_band: fractions shown as percents
 * - transactions_band: transaction counts
 * - department_coverage: department row count; low == high == 10
 * - department_reconciliation: department net_sales sum (actual) against
 *   the store total_sales (low == high)
 * - yoy_comp: ratio of sales to the same day one year earlier
 *
 * A rule missing from the catalog renders as a plain number, so a new
 * ETL rule shows a neutral value instead of a wrong currency sign.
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

export const RULE_UNITS: Record<string, RuleUnit> = {
  revenue_band: "dollars",
  avg_ticket_band: "dollars_cents",
  labor_pct_band: "percent",
  transactions_band: "count",
  yoy_comp: "ratio",
  revenue_zscore_28d: "zscore_dollars",
  gross_margin_band: "percent",
  department_coverage: "department_rows",
  department_reconciliation: "reconciliation_dollars",
};

export interface AnomalyValues {
  rule_id: string;
  actual_value: number;
  expected_low: number;
  expected_high: number;
  severity_score: number;
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const dollarsCents = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const wholeNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const plainNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function formatValue(unit: RuleUnit | undefined, value: number): string {
  switch (unit) {
    case "dollars":
    case "zscore_dollars":
    case "reconciliation_dollars":
      return dollars.format(value);
    case "dollars_cents":
      return dollarsCents.format(value);
    case "percent":
      return `${(value * 100).toFixed(1)}%`;
    case "count":
    case "department_rows":
      return wholeNumber.format(value);
    case "ratio":
      return `${value.toFixed(2)}x`;
    default:
      return plainNumber.format(value);
  }
}

export function describeAnomaly(flag: AnomalyValues): string {
  const unit = RULE_UNITS[flag.rule_id];
  const actual = formatValue(unit, flag.actual_value);
  const low = formatValue(unit, flag.expected_low);

  if (unit === "zscore_dollars") {
    return `Actual ${actual} (${flag.severity_score.toFixed(2)}σ from 28-day baseline ${low})`;
  }
  if (unit === "department_rows") {
    return `${actual} department rows (expected ${low})`;
  }
  if (unit === "reconciliation_dollars") {
    return `Department sum ${actual} (store total ${low})`;
  }

  const high = formatValue(unit, flag.expected_high);
  return `Actual ${actual} (expected ${low}–${high})`;
}

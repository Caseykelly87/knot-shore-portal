/**
 * Human-readable descriptions for anomaly flags.
 *
 * The API returns actual_value, expected_low and expected_high as bare
 * numbers; their unit depends on the metric the rule checks, and the
 * unit comes from lib/rule-catalog. This module turns a flag into the
 * sentence shown on /exceptions and on the store drilldown.
 *
 * A rule missing from the catalog renders as a plain number, so a new
 * ETL rule shows a neutral value instead of a wrong currency sign.
 */

import { ruleInfo, type RuleUnit } from "@/lib/rule-catalog";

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

/**
 * A flag's value in its rule's unit, with the same formatter as the
 * sentence: the actual value, either end of the band and the distance
 * from the band all use it.
 */
export function formatRuleValue(ruleId: string, value: number): string {
  return formatValue(ruleInfo(ruleId)?.unit, value);
}

/** The expected band; a band whose ends are equal is the one value. */
export function formatRuleBand(ruleId: string, low: number, high: number): string {
  const from = formatRuleValue(ruleId, low);
  const to = formatRuleValue(ruleId, high);
  return from === to ? from : `${from} to ${to}`;
}

/** A severity score, to two decimal places. */
export function formatSeverityScore(score: number): string {
  return score.toFixed(2);
}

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
  const unit = ruleInfo(flag.rule_id)?.unit;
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
  if (flag.rule_id === "gross_margin_band") {
    // One flag per store-day, carrying the department furthest outside
    // its band. The flag has no department id, so it cannot be named.
    return `Most extreme department margin ${actual} (expected ${low} to ${high})`;
  }

  return `Actual ${actual} (expected ${low} to ${high})`;
}

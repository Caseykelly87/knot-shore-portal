import type { components } from "@/lib/generated/api-types";

export interface StoreMetricItem {
  date: string;
  store_id: number;
  total_sales: number;
  transaction_count: number;
  avg_basket_size: number | null;
  labor_cost_pct: number | null;
}

export interface PaginatedStoreMetrics {
  total: number;
  limit: number;
  offset: number;
  items: StoreMetricItem[];
}

export interface AnomalyFlagItem {
  date: string;
  store_id: number;
  rule_id: string;
  actual_value: number;
  expected_low: number;
  expected_high: number;
  distance_from_band: number;
  severity_score: number;
  severity_level: string;
}

export interface PaginatedAnomalies {
  total: number;
  limit: number;
  offset: number;
  items: AnomalyFlagItem[];
}

export interface StoreRevenueRank {
  store_id: number;
  total_sales: number;
}

export interface SeverityCount {
  severity_level: string;
  count: number;
}

export interface DailySalesPoint {
  date: string;
  total_sales: number;
  transaction_count: number;
}

export interface DashboardSummary {
  start_date: string;
  end_date: string;
  total_sales: number;
  total_transactions: number;
  average_labor_cost_pct: number | null;
  top_stores_by_revenue: StoreRevenueRank[];
  exception_count_by_severity: SeverityCount[];
  daily_sales_trend: DailySalesPoint[];
}

/**
 * The API's GET /health, as generated from its OpenAPI document. The
 * payload never carries filesystem paths; /api/health also drops any
 * path field an older API sends.
 */
export type Health = components["schemas"]["HealthOut"];

/**
 * One row of the API's GET /dim-stores, as generated from its OpenAPI
 * document. Only stores open by the last date of the data are listed.
 */
export type DimStore = components["schemas"]["StoreDimensionOut"];

export interface DepartmentMetricItem {
  date: string;
  store_id: number;
  department_id: number;
  net_sales: number;
  transactions: number;
  units_sold: number;
  gross_margin_pct: number;
}

export interface PaginatedDepartmentMetrics {
  total: number;
  limit: number;
  offset: number;
  items: DepartmentMetricItem[];
}

/**
 * The ETL's detection_quality.json as the API serves it at
 * /insights/detection-quality, plus the contract verdict the API
 * reads from the report's floor checks. global, by_anomaly_type and the
 * false-positive fields cover
 * the scored rules only (scope.global_and_false_positive_rate_cover);
 * total_flags and flag_rate cover all rules.
 */
export interface DetectionQualityGlobal {
  injected_pairs: number;
  matched_pairs: number;
  recall: number;
}

export interface DetectionQualityAnomalyTypeStats {
  injected: number;
  matched: number;
  recall: number;
}

/** A rule with injected anomalies to be scored against. */
export interface DetectionQualityScoredRule {
  target_anomaly_types: string[];
  target_store_days: number;
  flagged_store_days: number;
  true_positives: number;
  recall: number;
  false_positives: number;
  other_injected_store_days: number;
}

/** A rule with nothing injected to score against; its flags are unlabelled outliers. */
export interface DetectionQualityUnscoredRule {
  flagged_store_days: number;
  on_clean_store_days: number;
  on_injected_store_days: number;
}

export interface DetectionQualityScope {
  matching: string;
  injected_anomaly_types: string[];
  scored_rule_ids: string[];
  unscored_rule_ids: string[];
  global_and_false_positive_rate_cover: "scored_rules";
  thresholds_derived_from_this_data?: boolean | null;
  limits?: string | null;
  /** Dates the training evaluation covers. Absent or null on older reports. */
  window?: DetectionQualityWindow | null;
  /** Sim seed the thresholds were fitted on. Absent or null on older reports. */
  training_seed?: number | null;
}

export interface DetectionQualityWindow {
  start: string;
  end: string;
}

/**
 * The same evaluation run on a second sim seed, with the thresholds left
 * as fitted on the training seed. Absent or null when the report was built
 * without a holdout tree. Its floor checks count toward the verdict.
 */
export interface DetectionQualityHoldout {
  seed: number;
  window: DetectionQualityWindow;
  thresholds_refit: boolean;
  global: DetectionQualityGlobal;
  by_anomaly_type: Record<string, DetectionQualityAnomalyTypeStats>;
  false_positive_rate: number;
  false_positives: number;
  negative_universe: number;
  flag_rate: number;
  total_flags: number;
  total_metric_rows: number;
  scored_rules: Record<string, DetectionQualityScoredRule>;
  unscored_rules: Record<string, DetectionQualityUnscoredRule>;
  unlabelled_outlier_store_days: number;
}

/**
 * The training seed's dates after the last date any threshold was fitted
 * on (fitted_through), thresholds not refitted. Its floor checks are shown
 * but never change the verdict.
 */
export interface DetectionQualityTimeHoldout extends DetectionQualityHoldout {
  fitted_through: string;
}

/** The floor a scored rule must meet. */
export interface DetectionQualityScoredFloor {
  min_recall: number;
  max_false_positive_rate: number;
}

export interface DetectionQualityFloors {
  scored_rules: Record<string, DetectionQualityScoredFloor>;
  unscored_rules: { max_clean_flags_per_1000: number };
  /** Data sets on which a broken floor fails the ETL's build. */
  blocking_data_sets: string[];
}

/** One check: a value against a lower (at_least) or upper (at_most) limit. */
export interface DetectionQualityFloorCheck {
  value: number | null;
  at_least?: number | null;
  at_most?: number | null;
  passes: boolean;
}

export interface DetectionQualityFloorCheckSet {
  blocks_build: boolean;
  passes: boolean;
  /** Per rule, its checks by name (recall, false_positive_rate, clean_flags_per_1000). */
  rules: Record<string, Record<string, DetectionQualityFloorCheck>>;
}

export interface DetectionQualityContract {
  covers: "all_rules";
  blocking_data_sets: string[];
  description: string;
  passes: boolean;
  reasons: string[];
  /** Failed checks on a data set that does not block (the time-based holdout). */
  shown_only_failures: string[];
}

export interface DetectionQuality {
  global: DetectionQualityGlobal;
  by_anomaly_type: Record<string, DetectionQualityAnomalyTypeStats>;
  false_positive_rate: number;
  false_positives: number;
  negative_universe: number;
  flag_rate: number;
  total_flags: number;
  total_metric_rows: number;
  scored_rules: Record<string, DetectionQualityScoredRule>;
  unscored_rules: Record<string, DetectionQualityUnscoredRule>;
  unlabelled_outlier_store_days: number;
  scope: DetectionQualityScope;
  holdout?: DetectionQualityHoldout | null;
  time_holdout?: DetectionQualityTimeHoldout | null;
  floors: DetectionQualityFloors;
  floor_checks: Record<string, DetectionQualityFloorCheckSet>;
  contract: DetectionQualityContract;
}

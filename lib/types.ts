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

/** Where the API read one grocery file from, and whether it parses. */
export interface HealthDataset {
  source: "database" | "live" | "fixture";
  readable: boolean;
  /** Latest date in the data set; null for data sets without dates. */
  data_through: string | null;
}

export interface GroceryHealth {
  status: "healthy" | "unavailable";
  /**
   * "database" when the grocery data comes from the API's database. In
   * file mode: "live" when every file is a configured path, "fixture"
   * when none is, "mixed" otherwise.
   */
  mode: "database" | "live" | "fixture" | "mixed";
  /** Why the files are served instead of the database; null in database mode. */
  reason: "not_configured" | "unreachable" | "empty" | null;
  data_through: string | null;
  last_run: {
    run_id: number;
    status: "running" | "succeeded" | "failed";
    started_at: string;
    finished_at: string | null;
  } | null;
  stale: boolean;
  datasets: Record<string, HealthDataset>;
}

export interface MacroHealth {
  status: "healthy" | "unavailable" | "not_configured";
  reason?: string;
}

/** Mirrors the API's GET /health. The payload never carries filesystem paths. */
export interface Health {
  status: "healthy" | "degraded" | "unhealthy";
  version: string;
  grocery_pipeline: GroceryHealth;
  macro_pipeline: MacroHealth;
}

export interface DimStore {
  store_id: number;
  store_name: string;
  address: string;
  city: string;
  zip: string;
  county_fips: string;
  trade_area_profile: string;
  sqft: number;
  open_date: string;
  base_daily_revenue: number;
}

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
 * computes. global, by_anomaly_type and the false-positive fields cover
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
 * without a holdout tree. It has no bearing on the regression-floor verdict.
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

export interface DetectionQualityContract {
  covers: "scored_rules";
  rule_ids: string[];
  description: string;
  global_recall_threshold: number;
  fpr_threshold: number;
  passes: boolean;
  reasons: string[];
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
  contract: DetectionQualityContract;
}

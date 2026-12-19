import type { PipelineHealthPayload, PipelineRunPayload } from "@/lib/api-types";

/** A run as /health/pipeline lists it; fields can be overridden. */
export function sampleRun(over: Partial<PipelineRunPayload> = {}): PipelineRunPayload {
  return {
    run_id: 47,
    status: "succeeded",
    macro_status: "succeeded",
    trigger: "cloud-scheduler",
    chain_id: "knot-shore",
    started_at: "2026-12-18T10:07:47.055Z",
    finished_at: "2026-12-18T10:07:53.774Z",
    duration_seconds: 6.719,
    business_date_from: "2026-12-17",
    business_date_to: "2026-12-17",
    rows_store: 26,
    rows_department: 260,
    rows_flags: 1,
    ...over,
  };
}

/** A healthy /health/pipeline answer in database mode; fields can be overridden. */
export function sampleHealth(over: Partial<PipelineHealthPayload> = {}): PipelineHealthPayload {
  return {
    source: "database",
    reason: null,
    as_of: "2026-12-18T16:00:00Z",
    data_through: "2026-12-17",
    target_data_through: "2026-12-17",
    on_target: true,
    stale: false,
    chain_id: "knot-shore",
    runs: [
      sampleRun({
        run_id: 48,
        trigger: "github-schedule",
        started_at: "2026-12-18T16:50:27.957Z",
        finished_at: "2026-12-18T16:50:37.582Z",
        duration_seconds: 9.625,
        business_date_from: null,
        business_date_to: null,
        rows_store: 0,
        rows_department: 0,
        rows_flags: 0,
      }),
      sampleRun(),
    ],
    run_totals: {
      runs: 23,
      succeeded: 23,
      failed: 0,
      running: 0,
      first_started_at: "2026-12-11T10:00:00Z",
      last_succeeded_at: "2026-12-18T16:50:37.582Z",
      failed_since_last_success: 0,
    },
    marts: [
      { name: "dashboard_summary", readable: true, current: true, data_through: "2026-12-17", source_load_id: 47, built_at: "2026-12-18T10:08:30Z" },
      { name: "store_summary", readable: true, current: true, data_through: "2026-12-17", source_load_id: 47, built_at: "2026-12-18T10:08:35Z" },
      { name: "department_summary", readable: true, current: true, data_through: "2026-12-17", source_load_id: 47, built_at: "2026-12-18T10:08:33Z" },
      { name: "exception_list", readable: true, current: true, data_through: "2026-12-17", source_load_id: 47, built_at: "2026-12-18T10:08:28Z" },
      { name: "dim_store", readable: true, current: true, data_through: null, source_load_id: null, built_at: null },
    ],
    tables: [
      { table: "grocery.store_daily_metrics", layer: "landing", rows: 24814 },
      { table: "grocery.department_daily_metrics", layer: "landing", rows: 247902 },
      { table: "grocery.anomaly_flags", layer: "landing", rows: 2039 },
      { table: "grocery.dim_stores", layer: "landing", rows: 34 },
      { table: "marts.exception_list", layer: "mart", rows: null },
    ],
    ...over,
  };
}

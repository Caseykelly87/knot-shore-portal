/**
 * Payload types of the API's summary endpoints, taken from
 * lib/generated/api-types.ts (generated from the API's OpenAPI document
 * with `pnpm api-types`). Field names, nesting and nullability are the
 * API's own; nothing here restates them.
 *
 * One deliberate change: served_from and the top-level data_through are
 * optional. Older API releases do not send them (data_through repeats
 * freshness.data_through, which the portal reads), and the portal may be
 * deployed against either.
 */

import type { components, operations } from "@/lib/generated/api-types";

type Schemas = components["schemas"];

/** Which part of the API answered a summary: its mart, its landing tables or its bundled files. */
export type ServedFrom = Schemas["DashboardOut"]["served_from"];

type Received<T extends { served_from: ServedFrom; data_through: string | null }> = Omit<
  T,
  "served_from" | "data_through"
> & {
  served_from?: ServedFrom;
  data_through?: string | null;
};

export type ApiFreshness = Schemas["FreshnessOut"];
export type DateWindow = Schemas["DateWindow"];
export type SummaryPeriodKpis = Schemas["StorePeriodKpis"];
export type DepartmentPeriodPayload = Schemas["DepartmentPeriodKpis"];

export type DashboardSummaryPayload = Received<Schemas["DashboardOut"]>;
export type StoresSummaryPayload = Received<Schemas["StoresOut"]>;
export type StoreSummaryPayload = Received<Schemas["StoreDetailOut"]>;
export type DepartmentsSummaryPayload = Received<Schemas["DepartmentsOut"]>;
export type DepartmentSummaryPayload = Received<Schemas["DepartmentDetailOut"]>;
export type ExceptionsSummaryPayload = Received<Schemas["ExceptionsOut"]>;

/** /health/pipeline, read by the pipeline page; not a summary, so taken as the API sends it. */
export type PipelineHealthPayload = Schemas["PipelineHealthOut"];
export type PipelineRunPayload = Schemas["PipelineRun"];
export type DbtBuildPayload = Schemas["DbtBuild"];
export type DbtProblemPayload = Schemas["DbtProblem"];

/**
 * A summary response without its envelope (freshness, served_from and
 * data_through): the part the page's figures come from, and what a
 * snapshot file holds.
 */
export type SummaryBody<T> = Omit<T, "freshness" | "served_from" | "data_through">;

/** Query parameters of GET /summary/exceptions. */
export type ExceptionsQueryParams = NonNullable<
  operations["get_exceptions_summary_exceptions_get"]["parameters"]["query"]
>;

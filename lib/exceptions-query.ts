/**
 * The /exceptions view as a query: which flags (severity, rule, store,
 * date range) and which page of them.
 *
 * The page's URL holds this state. The server reads it, sends it to the
 * API's /summary/exceptions as query parameters and writes it back into
 * links, so a filtered page can be bookmarked and shared and the browser
 * receives one page of rows, not every flag.
 *
 * The API answers 422 to a severity it does not know and to a malformed
 * date or number, and 400 to an end date before the start date. The
 * portal would read either as an upstream failure, so such values are
 * dropped here and never sent. A rule or store the data does not have is
 * a valid query: the API answers an empty page.
 *
 * Pure: imported by the server loader and by client components.
 */

import type { ExceptionsQueryParams } from "@/lib/api-types";

export const SEVERITIES = ["critical", "warning", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Flags per page. */
export const EXCEPTIONS_PAGE_SIZE = 50;

/** The API refuses an offset above this. */
const MAX_API_OFFSET = 100_000;

/** The last page whose offset the API accepts. */
export const MAX_EXCEPTIONS_PAGE = Math.floor(MAX_API_OFFSET / EXCEPTIONS_PAGE_SIZE) + 1;

/** Largest store id the API's integer parameter takes. */
const MAX_STORE_ID = 2_147_483_647;

export interface ExceptionsQuery {
  severity?: Severity;
  ruleId?: string;
  storeId?: number;
  /** YYYY-MM-DD, inclusive. */
  dateFrom?: string;
  /** YYYY-MM-DD, inclusive. */
  dateTo?: string;
  /** 1-based. */
  page: number;
}

/** Next's searchParams prop, or URLSearchParams from the browser. */
export type SearchParamsInput = URLSearchParams | Record<string, string | string[] | undefined>;

function first(params: SearchParamsInput, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function isSeverity(value: string | undefined): value is Severity {
  return (SEVERITIES as readonly string[]).includes(value ?? "");
}

const RULE_ID = /^[a-z][a-z0-9_]{0,63}$/;
const DIGITS = /^\d+$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date in YYYY-MM-DD form. */
function isIsoDate(value: string | undefined): value is string {
  const m = value ? ISO_DATE.exec(value) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

function storeIdFrom(value: string | undefined): number | undefined {
  if (!value || !DIGITS.test(value)) return undefined;
  const id = Number(value);
  return id <= MAX_STORE_ID ? id : undefined;
}

function pageFrom(value: string | undefined): number {
  if (!value || !DIGITS.test(value)) return 1;
  return Math.min(Math.max(Number(value), 1), MAX_EXCEPTIONS_PAGE);
}

export function parseExceptionsQuery(params: SearchParamsInput): ExceptionsQuery {
  const query: ExceptionsQuery = { page: pageFrom(first(params, "page")) };

  const severity = first(params, "severity");
  if (isSeverity(severity)) query.severity = severity;

  const rule = first(params, "rule");
  if (rule && RULE_ID.test(rule)) query.ruleId = rule;

  const storeId = storeIdFrom(first(params, "store"));
  if (storeId !== undefined) query.storeId = storeId;

  const from = first(params, "from");
  const to = first(params, "to");
  if (isIsoDate(from)) query.dateFrom = from;
  // ISO dates compare as strings in calendar order.
  if (isIsoDate(to) && !(query.dateFrom && to < query.dateFrom)) query.dateTo = to;

  return query;
}

/** The API request for this view. Keys in a fixed order, so one view is one cache entry. */
export function exceptionsApiPath(query: ExceptionsQuery): string {
  // Typed against the API's parameters, so a renamed parameter fails the type check.
  const api: ExceptionsQueryParams = {
    limit: EXCEPTIONS_PAGE_SIZE,
    offset: (query.page - 1) * EXCEPTIONS_PAGE_SIZE,
    start_date: query.dateFrom,
    end_date: query.dateTo,
    severity: query.severity,
    rule_id: query.ruleId,
    store_id: query.storeId,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(api)) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  return `/summary/exceptions?${params.toString()}`;
}

/** The page URL for this view; defaults are left out. */
export function exceptionsHref(query: ExceptionsQuery, pathname = "/exceptions"): string {
  const params = new URLSearchParams();
  if (query.dateFrom) params.set("from", query.dateFrom);
  if (query.dateTo) params.set("to", query.dateTo);
  if (query.severity) params.set("severity", query.severity);
  if (query.ruleId) params.set("rule", query.ruleId);
  if (query.storeId !== undefined) params.set("store", String(query.storeId));
  if (query.page > 1) params.set("page", String(query.page));
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}

/** True when any filter is set (the page number is not a filter). */
export function hasFilters(query: ExceptionsQuery): boolean {
  return (
    query.severity !== undefined ||
    query.ruleId !== undefined ||
    query.storeId !== undefined ||
    query.dateFrom !== undefined ||
    query.dateTo !== undefined
  );
}

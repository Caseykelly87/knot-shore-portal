/**
 * The /triage list view as a query, and the addresses of triage pages.
 *
 * The same filters as the public /exceptions page (lib/exceptions-query.ts,
 * which parses them), plus the triage status. Values the API would refuse
 * are dropped here and never sent, as there.
 *
 * Pure: imported by the triage pages and by client components.
 */

import type { operations } from "@/lib/generated/api-types";
import {
  EXCEPTIONS_PAGE_SIZE,
  exceptionsHref,
  hasFilters,
  parseExceptionsQuery,
  type ExceptionsQuery,
  type SearchParamsInput,
} from "@/lib/exceptions-query";

type ListParams = NonNullable<operations["list_exceptions_triage_exceptions_get"]["parameters"]["query"]>;

export type TriageStatus = NonNullable<ListParams["status"]>;

/** The statuses in the order a flag usually moves through them, with their labels. */
export const TRIAGE_STATUSES: ReadonlyArray<{ value: TriageStatus; label: string }> = [
  { value: "open", label: "Open" },
  { value: "investigating", label: "Investigating" },
  { value: "resolved", label: "Resolved" },
  { value: "not_an_issue", label: "Not an issue" },
];

export function statusLabel(status: string): string {
  return TRIAGE_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export function isTriageStatus(value: unknown): value is TriageStatus {
  return TRIAGE_STATUSES.some((s) => s.value === value);
}

/** Most characters a note may have; the API refuses more. */
export const NOTE_MAX_LENGTH = 1000;

/** Flags per page, as on /exceptions. */
export const TRIAGE_PAGE_SIZE = EXCEPTIONS_PAGE_SIZE;

export interface TriageQuery extends ExceptionsQuery {
  status?: TriageStatus;
}

function first(params: SearchParamsInput, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export function parseTriageQuery(params: SearchParamsInput): TriageQuery {
  const query: TriageQuery = parseExceptionsQuery(params);
  const status = first(params, "status");
  if (isTriageStatus(status)) query.status = status;
  return query;
}

/** The API request for this view. */
export function triageListApiPath(query: TriageQuery): string {
  // Typed against the API's parameters, so a renamed parameter fails the type check.
  const api: ListParams = {
    limit: TRIAGE_PAGE_SIZE,
    offset: (query.page - 1) * TRIAGE_PAGE_SIZE,
    start_date: query.dateFrom,
    end_date: query.dateTo,
    severity: query.severity,
    rule_id: query.ruleId,
    store_id: query.storeId,
    status: query.status,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(api)) {
    if (value !== undefined && value !== null) params.set(key, String(value));
  }
  return `/triage/exceptions?${params.toString()}`;
}

/** The /triage page URL for this view; defaults are left out. */
export function triageHref(query: TriageQuery): string {
  const base = exceptionsHref(query, "/triage");
  if (!query.status) return base;
  return `${base}${base.includes("?") ? "&" : "?"}status=${query.status}`;
}

export function hasTriageFilters(query: TriageQuery): boolean {
  return hasFilters(query) || query.status !== undefined;
}

/** One flag: its date, store and rule. */
export interface FlagKey {
  date: string;
  storeId: number;
  ruleId: string;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RULE_PATH = /^[A-Za-z0-9_]{1,64}$/;
const DIGITS = /^\d{1,10}$/;

function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === value;
}

/** The flag a detail page's address names, or null when the API would refuse any part of it. */
export function parseFlagKey(date: string, store: string, rule: string): FlagKey | null {
  if (!isIsoDate(date) || !DIGITS.test(store) || !RULE_PATH.test(rule)) return null;
  const storeId = Number(store);
  if (storeId < 1 || storeId > 2_147_483_647) return null;
  return { date, storeId, ruleId: rule };
}

/** The flag's path below /triage/exceptions on the API and on the portal. */
export function flagPath(key: FlagKey): string {
  return `/${key.date}/${key.storeId}/${encodeURIComponent(key.ruleId)}`;
}

export function flagHref(key: FlagKey): string {
  return `/triage/exceptions${flagPath(key)}`;
}

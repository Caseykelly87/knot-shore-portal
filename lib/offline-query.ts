/**
 * Offline answers for the paginated /api/* routes.
 *
 * In offline mode the routes read a bundled fixture: the whole canonical
 * window for anomalies, the last 28 days of it for store-metrics and
 * department-metrics (lib/fixture-window.ts), whose routes say so in the
 * X-Fixture-Window header. They apply the same query parameters as the API
 * to those rows and return the same envelope ({ total, limit, offset,
 * items }), with a total that counts the rows the fixture holds, so a client
 * written against the API behaves the same against the demo build.
 *
 * Rules mirrored from the API:
 *   - limit defaults to 50 and must be 1 to 200; offset defaults to 0 and
 *     must be 0 to 100000.
 *   - start_date and end_date are inclusive YYYY-MM-DD bounds; a start
 *     after the end is a 400.
 *   - store_id and department_id are any positive integer; an id with no
 *     rows gives an empty page, not an error. severity_level and rule_id
 *     take the values the API lists.
 *   - A value that fails those checks is a 422 with a `detail` list.
 *   - Unknown parameters are ignored.
 *
 * Row order is the fixture's, which is the API's order (date, store_id,
 * then department_id or rule_id). Exact duplicate department rows are
 * kept, as the API keeps them.
 */

export const MAX_PAGE_SIZE = 200;
const DEFAULT_PAGE_SIZE = 50;
const MAX_OFFSET = 100_000;

export const SEVERITY_LEVELS = ["info", "warning", "critical"] as const;
export const RULE_IDS = [
  "revenue_band",
  "labor_pct_band",
  "avg_ticket_band",
  "transactions_band",
  "yoy_comp",
  "revenue_zscore_28d",
  "department_coverage",
  "gross_margin_band",
  "department_reconciliation",
] as const;

type Row = { date: string; store_id: number };

export interface OfflineQueryOptions {
  /** Filters beyond the dates and store_id that this route accepts. */
  departmentId?: boolean;
  severityLevel?: boolean;
  ruleId?: boolean;
}

export interface OfflineResult {
  status: number;
  body: unknown;
}

interface Problem {
  loc: ["query", string];
  msg: string;
}

function lastValue(params: URLSearchParams, name: string): string | null {
  const all = params.getAll(name);
  return all.length === 0 ? null : all[all.length - 1];
}

function intParam(
  params: URLSearchParams,
  name: string,
  min: number,
  max: number,
  problems: Problem[],
): number | null {
  const raw = lastValue(params, name);
  if (raw === null) return null;
  const n = /^-?\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    problems.push({ loc: ["query", name], msg: `must be an integer from ${min} to ${max}` });
    return null;
  }
  return n;
}

function dateParam(params: URLSearchParams, name: string, problems: Problem[]): string | null {
  const raw = lastValue(params, name);
  if (raw === null) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (m) {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (d.toISOString().slice(0, 10) === raw) return raw;
  }
  problems.push({ loc: ["query", name], msg: "must be a date in YYYY-MM-DD format" });
  return null;
}

function enumParam(
  params: URLSearchParams,
  name: string,
  allowed: readonly string[],
  problems: Problem[],
): string | null {
  const raw = lastValue(params, name);
  if (raw === null) return null;
  if (!allowed.includes(raw)) {
    problems.push({ loc: ["query", name], msg: `must be one of ${allowed.join(", ")}` });
    return null;
  }
  return raw;
}

export function queryOfflineRows<T extends Row>(
  rows: readonly T[],
  params: URLSearchParams,
  options: OfflineQueryOptions = {},
): OfflineResult {
  const problems: Problem[] = [];
  const startDate = dateParam(params, "start_date", problems);
  const endDate = dateParam(params, "end_date", problems);
  const storeId = intParam(params, "store_id", 1, Number.MAX_SAFE_INTEGER, problems);
  const departmentId = options.departmentId
    ? intParam(params, "department_id", 1, Number.MAX_SAFE_INTEGER, problems)
    : null;
  const severityLevel = options.severityLevel
    ? enumParam(params, "severity_level", SEVERITY_LEVELS, problems)
    : null;
  const ruleId = options.ruleId ? enumParam(params, "rule_id", RULE_IDS, problems) : null;
  const limit = intParam(params, "limit", 1, MAX_PAGE_SIZE, problems) ?? DEFAULT_PAGE_SIZE;
  const offset = intParam(params, "offset", 0, MAX_OFFSET, problems) ?? 0;

  if (problems.length > 0) {
    return { status: 422, body: { detail: problems } };
  }
  if (startDate !== null && endDate !== null && startDate > endDate) {
    return { status: 400, body: { detail: "start_date must be on or before end_date." } };
  }

  const matched = rows.filter((r) => {
    if (startDate !== null && r.date < startDate) return false;
    if (endDate !== null && r.date > endDate) return false;
    if (storeId !== null && r.store_id !== storeId) return false;
    const loose = r as unknown as Record<string, unknown>;
    if (departmentId !== null && loose.department_id !== departmentId) return false;
    if (severityLevel !== null && loose.severity_level !== severityLevel) return false;
    if (ruleId !== null && loose.rule_id !== ruleId) return false;
    return true;
  });

  return {
    status: 200,
    body: {
      total: matched.length,
      limit,
      offset,
      items: matched.slice(offset, offset + limit),
    },
  };
}

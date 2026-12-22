/**
 * The portal server's client for the API's /triage routes. Server only:
 * imported by the triage pages and server actions under app/triage, never
 * by a client component, so the browser never calls these routes.
 *
 * Every call but the demo capacity check sends the signed-in user's
 * session token as a bearer token (the caller gets it from
 * lib/auth/session.ts; nothing here reads a cookie or the request). The
 * capacity check needs no token, since it runs before the demo sign-up.
 * Every call is made with cache "no-store": a triage
 * answer is one user's view, and no tag, data cache entry or revalidation
 * touches it.
 *
 * Any answer but a 2xx becomes a TriageApiError with the API's code
 * (stale with the current state, demo_full with Retry-After, forbidden
 * and the rest), or one this client names when the API sent none.
 */

import type { components } from "@/lib/generated/api-types";
import { getUpstreamBaseUrl, PAGE_UPSTREAM_BUDGET_MS } from "@/lib/api-mode";
import { flagPath, triageListApiPath, type FlagKey, type TriageQuery, type TriageStatus } from "@/lib/triage-query";

type Schemas = components["schemas"];

export type TriageMe = Schemas["MeOut"];
export type TriageWorkspace = Schemas["WorkspaceOut"];
export type TriagedException = Schemas["TriagedExceptionOut"];
export type TriagedExceptions = Schemas["TriagedExceptionsOut"];
export type TriagedExceptionDetail = Schemas["TriagedExceptionDetailOut"];
export type TriageNote = Schemas["NoteOut"];
export type TriageAuditEntry = Schemas["AuditEntryOut"];
export type TriageChange = Schemas["TriagedExceptionChangeOut"];
export type TriageNoteCreated = Schemas["NoteCreatedOut"];
export type TriageOrphans = Schemas["OrphansOut"];
export type TriageDemo = Schemas["DemoOut"];
export type TriageDemoCapacity = Schemas["DemoCapacityOut"];

/** The API's error codes, and three of this client's own: unauthorized (401), unreachable (no answer) and error (anything else). */
export type TriageErrorCode = Schemas["TriageErrorOut"]["code"] | "unauthorized" | "unreachable" | "error";

const API_CODES: ReadonlySet<string> = new Set<Schemas["TriageErrorOut"]["code"]>([
  "not_found",
  "no_workspace",
  "forbidden",
  "stale",
  "limit_reached",
  "demo_full",
  "already_member",
  "invalid",
  "busy",
]);

/** The code for an answer that carried none of the API's codes. */
function codeForStatus(status: number): TriageErrorCode {
  switch (status) {
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 422:
      return "invalid";
    case 429:
      return "demo_full";
    case 503:
      return "busy";
    default:
      return "error";
  }
}

export class TriageApiError extends Error {
  constructor(
    /** The HTTP status, or 0 when no answer came. */
    readonly status: number,
    readonly code: TriageErrorCode,
    readonly detail: string,
    /** On a stale status change: the flag as it is now. */
    readonly current: TriagedException | null = null,
    /** Seconds the API asked the caller to wait (Retry-After), on 429 and 503. */
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(`triage API ${status} ${code}: ${detail}`);
    this.name = "TriageApiError";
  }
}

/** How long one call may take: the API and its database may be starting from zero. */
export const TRIAGE_REQUEST_TIMEOUT_MS = PAGE_UPSTREAM_BUDGET_MS;

function retryAfter(res: Response): number | null {
  const raw = res.headers.get("retry-after");
  if (raw === null || raw.trim() === "") return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

async function errorFrom(res: Response): Promise<TriageApiError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Not JSON: the status alone decides.
  }
  const fields = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code =
    typeof fields.code === "string" && API_CODES.has(fields.code)
      ? (fields.code as TriageErrorCode)
      : codeForStatus(res.status);
  const detail = typeof fields.detail === "string" ? fields.detail : `status ${res.status}`;
  const current =
    fields.current && typeof fields.current === "object" ? (fields.current as TriagedException) : null;
  return new TriageApiError(res.status, code, detail, current, retryAfter(res));
}

/** One call to the API; a null token sends no Authorization header. */
async function call<T>(token: string | null, method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${getUpstreamBaseUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TRIAGE_REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.name : "fetch failed";
    throw new TriageApiError(0, "unreachable", `no answer from the API (${reason})`);
  }
  if (!res.ok) throw await errorFrom(res);
  try {
    return (await res.json()) as T;
  } catch {
    throw new TriageApiError(res.status, "error", "the API's answer was not JSON");
  }
}

export function getMe(token: string): Promise<TriageMe> {
  return call(token, "GET", "/triage/me");
}

export function listExceptions(token: string, query: TriageQuery): Promise<TriagedExceptions> {
  return call(token, "GET", triageListApiPath(query));
}

export function getException(token: string, key: FlagKey): Promise<TriagedExceptionDetail> {
  return call(token, "GET", `/triage/exceptions${flagPath(key)}`);
}

export function acknowledge(token: string, key: FlagKey): Promise<TriageChange> {
  return call(token, "POST", `/triage/exceptions${flagPath(key)}/acknowledge`);
}

export function changeStatus(
  token: string,
  key: FlagKey,
  status: TriageStatus,
  version: number,
): Promise<TriageChange> {
  const body: Schemas["StatusChangeIn"] = { status, version };
  return call(token, "PUT", `/triage/exceptions${flagPath(key)}/status`, body);
}

export function addNote(token: string, key: FlagKey, text: string): Promise<TriageNoteCreated> {
  const body: Schemas["NoteIn"] = { body: text };
  return call(token, "POST", `/triage/exceptions${flagPath(key)}/notes`, body);
}

export function listOrphans(token: string): Promise<TriageOrphans> {
  return call(token, "GET", "/triage/orphans");
}

export function startDemo(token: string): Promise<TriageDemo> {
  return call(token, "POST", "/triage/demo");
}

/** Whether a demo can start now. Sends no token: the visitor has no account yet. */
export function demoCapacity(): Promise<TriageDemoCapacity> {
  return call(null, "GET", "/triage/demo/capacity");
}

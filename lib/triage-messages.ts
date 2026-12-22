/**
 * What the triage pages say when the API refuses or fails, in plain
 * words. Pure: imported by the pages, the server actions and tests.
 */

import type { TriageErrorCode } from "@/lib/triage-api";

/** Whole minutes, at least one, for a Retry-After in seconds. */
function minutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

export function triageErrorMessage(code: TriageErrorCode, retryAfterSeconds: number | null = null): string {
  switch (code) {
    case "stale":
      return "Someone else changed this flag after you opened it, so your change was not saved.";
    case "forbidden":
      return "Your role in this workspace can read flags but not change them.";
    case "limit_reached":
      return "This workspace has reached its limit, so the change was not saved.";
    case "not_found":
      return "This flag is no longer in the data.";
    case "no_workspace":
      return "You are signed in but not part of a workspace yet. Start the demo to get one.";
    case "demo_full": {
      const m = retryAfterSeconds === null ? null : minutes(retryAfterSeconds);
      const wait = m === null ? "later" : m === 1 ? "in about a minute" : `in about ${m} minutes`;
      return `Every demo place is taken right now. Try again ${wait}.`;
    }
    case "already_member":
      return "You already have a workspace.";
    case "invalid":
      return "The triage service did not accept that request.";
    case "busy":
      return "The database is busy. Try again in a moment.";
    case "unauthorized":
      return "Your session has ended. Sign in again.";
    case "unreachable":
    case "error":
      return "The triage service did not answer. Try again in a moment.";
  }
}

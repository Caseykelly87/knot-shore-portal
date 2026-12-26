/**
 * The states a triage form shows after its server action, and the
 * mapping from an API answer to them. Imported by the server actions
 * (app/triage/actions.ts) and tests; client forms import its types only.
 */

import { TriageApiError, type TriageDemoCapacity, type TriagedException } from "@/lib/triage-api";
import { triageErrorMessage } from "@/lib/triage-messages";

export type ChangeResult =
  | { kind: "idle" }
  | { kind: "ok"; exception: TriagedException }
  | { kind: "stale"; current: TriagedException; message: string }
  | { kind: "error"; message: string };

/**
 * The demo's answer. On an error, accountRemoved says whether the server
 * deleted the demo account made for this attempt, so the browser signs
 * out of it.
 */
export type DemoResult = { kind: "ok" } | { kind: "error"; message: string; accountRemoved?: boolean };

/**
 * Whether the demo sign-up may go ahead. "unknown" means the capacity
 * check failed: the sign-up does not go ahead then either, so no account
 * is made for a demo that may not start.
 */
export type DemoCapacityResult =
  | { kind: "available" }
  | { kind: "full"; message: string }
  | { kind: "unknown"; message: string };

export const DEMO_FULL_MESSAGE = "All demo sandboxes are in use right now. Try again later.";
export const DEMO_CAPACITY_UNKNOWN_MESSAGE =
  "The portal could not check for a free demo sandbox right now, so no account was made. Try again later.";

/** The demo's answer when the portal's server finds no session right after the sign-up. */
export const DEMO_SESSION_LOST_MESSAGE =
  "The portal could not confirm the new sign-in, so the demo did not start. Try again later.";

export const IDLE: ChangeResult = { kind: "idle" };

/** A failed call as the form state; anything but a TriageApiError is a plain failure. */
export function changeFailure(err: unknown): ChangeResult {
  if (err instanceof TriageApiError) {
    if (err.code === "stale" && err.current) {
      return { kind: "stale", current: err.current, message: triageErrorMessage("stale") };
    }
    return { kind: "error", message: triageErrorMessage(err.code, err.retryAfterSeconds) };
  }
  return { kind: "error", message: triageErrorMessage("error") };
}

/** The demo's answer: already a member counts as done, since the user has a workspace to go to. */
export function demoFailure(err: unknown): DemoResult {
  if (err instanceof TriageApiError) {
    if (err.code === "already_member") return { kind: "ok" };
    if (err.code === "forbidden") {
      return { kind: "error", message: "This account cannot start a demo." };
    }
    return { kind: "error", message: triageErrorMessage(err.code, err.retryAfterSeconds) };
  }
  return { kind: "error", message: triageErrorMessage("error") };
}

/** The capacity answer as the form state; a seat must be both available and counted. */
export function demoCapacityResult(capacity: TriageDemoCapacity): DemoCapacityResult {
  if (capacity.available === true && capacity.seats_left > 0) return { kind: "available" };
  return { kind: "full", message: DEMO_FULL_MESSAGE };
}

/** A failed capacity check: cannot tell, so the sign-up waits. */
export function demoCapacityFailure(): DemoCapacityResult {
  return { kind: "unknown", message: DEMO_CAPACITY_UNKNOWN_MESSAGE };
}

/**
 * One log line for each failed triage server action, so a failure the
 * visitor sees also leaves a trace on the portal's server. Server only.
 *
 * A line names the action, the step that failed and a short reason code.
 * It never carries a session token, a user id, a username, a secret or an
 * error's message (a message can quote any of those): only codes.
 */

import { logger } from "@/lib/logger";
import { TriageApiError } from "@/lib/triage-api";

export type TriageActionName =
  | "acknowledge"
  | "change_status"
  | "add_note"
  | "start_demo"
  | "demo_capacity"
  | "demo_cleanup";

/** session: the sign-in check; api: the call to the API; cleanup: removing a demo account. */
export type TriageStep = "session" | "api" | "cleanup";

const CODE = /^[a-z0-9_.:-]{1,80}$/;

/** A reason as a code safe to log; anything else is "unknown". */
export function reasonCode(reason: string): string {
  return CODE.test(reason) ? reason : "unknown";
}

/**
 * A failure as a code: an API error's status and code, such as
 * "503:unavailable", or the error's class name, never its message.
 */
export function errorCode(err: unknown): string {
  if (err instanceof TriageApiError) return reasonCode(`${err.status}:${err.code}`);
  if (err && typeof err === "object") {
    const status = (err as { status?: unknown }).status;
    const name = (err as { name?: unknown }).name;
    const parts = [typeof status === "number" ? String(status) : null, typeof name === "string" ? name.toLowerCase() : null];
    const code = parts.filter(Boolean).join(":");
    if (code) return reasonCode(code);
  }
  return "unknown";
}

/** Writes the one line for a failed action. Cleanup failures are errors, since they leave an account behind. */
export function logActionFailure(action: TriageActionName, step: TriageStep, reason: string): void {
  const code = reasonCode(reason);
  const fields = { event: "triage_action_failed", action, step, reason: code };
  const text = `triage ${action} failed at the ${step} step: ${code}`;
  if (step === "cleanup") logger.error(fields, text);
  else logger.warn(fields, text);
}

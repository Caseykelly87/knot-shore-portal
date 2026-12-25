"use server";

/**
 * The server actions behind the triage forms. Each gets the session
 * token on the portal server and calls the API from there, so the browser
 * never calls the API's triage routes. The flag a form acts on is bound
 * by the page and checked again here; the API and the database decide
 * whether the user may make the change. Nothing here revalidates a cache:
 * the form refreshes its own page, which renders per request.
 *
 * Every action answers 404 while triage is off (requireTriageEnabled,
 * also run first by checkSession), before it reaches the sign-in
 * provider or the API.
 *
 * Every failure writes one log line naming the action, the step and a
 * reason code (lib/triage-log.ts), with no token, user id or secret.
 */

import { redirect } from "next/navigation";
import { SIGN_IN_PATH } from "@/lib/auth/config";
import { checkSession, requireTriageEnabled } from "@/lib/auth/session";
import { discardCurrentDemoAccount } from "@/lib/auth/demo-account";
import { errorCode, logActionFailure, type TriageActionName } from "@/lib/triage-log";
import * as api from "@/lib/triage-api";
import { NOTE_MAX_LENGTH, parseFlagKey, isTriageStatus, type FlagKey } from "@/lib/triage-query";
import {
  changeFailure,
  demoCapacityFailure,
  demoCapacityResult,
  demoFailure,
  DEMO_SESSION_LOST_MESSAGE,
  type ChangeResult,
  type DemoCapacityResult,
  type DemoResult,
} from "@/lib/triage-actions";

function checkedKey(key: FlagKey): FlagKey | null {
  return parseFlagKey(String(key?.date), String(key?.storeId), String(key?.ruleId));
}

const BAD_FLAG: ChangeResult = { kind: "error", message: "That flag address is not valid." };

/** The session token, or a logged failure and a redirect to the sign-in page. */
async function tokenFor(action: TriageActionName): Promise<string> {
  const session = await checkSession();
  if (!session.ok) {
    logActionFailure(action, "session", session.reason);
    redirect(SIGN_IN_PATH);
  }
  return session.token;
}

/** A failed API call as the form state, with its log line. */
function failedChange(action: TriageActionName, err: unknown): ChangeResult {
  logActionFailure(action, "api", errorCode(err));
  return changeFailure(err);
}

export async function acknowledgeAction(key: FlagKey): Promise<ChangeResult> {
  const flag = checkedKey(key);
  if (!flag) return BAD_FLAG;
  const token = await tokenFor("acknowledge");
  try {
    const { exception } = await api.acknowledge(token, flag);
    return { kind: "ok", exception };
  } catch (err) {
    return failedChange("acknowledge", err);
  }
}

export async function changeStatusAction(
  key: FlagKey,
  _previous: ChangeResult,
  form: FormData,
): Promise<ChangeResult> {
  const flag = checkedKey(key);
  if (!flag) return BAD_FLAG;
  const status = form.get("status");
  const version = Number(form.get("version"));
  if (!isTriageStatus(status)) return { kind: "error", message: "Choose a status." };
  if (!Number.isInteger(version) || version < 0) {
    return { kind: "error", message: "Reload the page and try again." };
  }
  const token = await tokenFor("change_status");
  try {
    const { exception } = await api.changeStatus(token, flag, status, version);
    return { kind: "ok", exception };
  } catch (err) {
    return failedChange("change_status", err);
  }
}

export async function addNoteAction(key: FlagKey, _previous: ChangeResult, form: FormData): Promise<ChangeResult> {
  const flag = checkedKey(key);
  if (!flag) return BAD_FLAG;
  const raw = form.get("body");
  const body = typeof raw === "string" ? raw.trim() : "";
  if (body.length === 0) return { kind: "error", message: "Write a note first." };
  if (body.length > NOTE_MAX_LENGTH) {
    return { kind: "error", message: `A note can be at most ${NOTE_MAX_LENGTH} characters.` };
  }
  const token = await tokenFor("add_note");
  try {
    const { exception } = await api.addNote(token, flag, body);
    return { kind: "ok", exception };
  } catch (err) {
    return failedChange("add_note", err);
  }
}

/**
 * Whether a demo can start now, asked before the demo sign-up so a full
 * demo makes no account. Needs no session. A failed check is "unknown",
 * and the sign-up waits for a later try.
 */
export async function demoCapacityAction(): Promise<DemoCapacityResult> {
  requireTriageEnabled();
  try {
    return demoCapacityResult(await api.demoCapacity());
  } catch (err) {
    logActionFailure("demo_capacity", "api", errorCode(err));
    return demoCapacityFailure();
  }
}

export type StartDemoOptions = {
  /**
   * True when the browser made the demo account in this same click: if
   * the demo then cannot start, the account is deleted (only when it is a
   * generated demo account) so no account is left behind.
   */
  discardOnFailure?: boolean;
};

export async function startDemoAction(options?: StartDemoOptions): Promise<DemoResult> {
  // No redirect here: the browser that made the account must hear that the
  // demo did not start, so it can remove the account itself.
  const session = await checkSession();
  if (!session.ok) {
    logActionFailure("start_demo", "session", session.reason);
    return { kind: "error", message: DEMO_SESSION_LOST_MESSAGE, accountRemoved: false };
  }
  let failure: DemoResult;
  try {
    await api.startDemo(session.token);
    return { kind: "ok" };
  } catch (err) {
    failure = demoFailure(err);
    // already_member reads as done: the user has a workspace, so nothing is removed.
    if (failure.kind === "ok") return failure;
    logActionFailure("start_demo", "api", errorCode(err));
  }
  // Only a literal true counts: the argument comes from the browser.
  const accountRemoved = options?.discardOnFailure === true ? await discardCurrentDemoAccount() : false;
  return { ...failure, accountRemoved };
}

/** What the browser reports when it could not remove the demo account it made. */
const CLEANUP_PROBLEMS = new Set(["delete_failed", "no_user", "other_user"]);

/**
 * Logs that the browser could not remove the demo account its click
 * made, so the account left behind shows in the portal's log. Needs no
 * session (the session may be what failed) and takes only a fixed code.
 */
export async function reportDemoCleanupFailure(problem: unknown): Promise<void> {
  requireTriageEnabled();
  const code = typeof problem === "string" && CLEANUP_PROBLEMS.has(problem) ? problem : "unknown";
  logActionFailure("demo_cleanup", "cleanup", `browser:${code}`);
}

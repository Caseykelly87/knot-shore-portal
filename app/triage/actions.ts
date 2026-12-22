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
 * also run first by requireSessionToken), before it reaches the sign-in
 * provider or the API.
 */

import { requireSessionToken, requireTriageEnabled } from "@/lib/auth/session";
import { discardCurrentDemoAccount } from "@/lib/auth/demo-account";
import * as api from "@/lib/triage-api";
import { NOTE_MAX_LENGTH, parseFlagKey, isTriageStatus, type FlagKey } from "@/lib/triage-query";
import {
  changeFailure,
  demoCapacityFailure,
  demoCapacityResult,
  demoFailure,
  type ChangeResult,
  type DemoCapacityResult,
  type DemoResult,
} from "@/lib/triage-actions";

function checkedKey(key: FlagKey): FlagKey | null {
  return parseFlagKey(String(key?.date), String(key?.storeId), String(key?.ruleId));
}

const BAD_FLAG: ChangeResult = { kind: "error", message: "That flag address is not valid." };

export async function acknowledgeAction(key: FlagKey): Promise<ChangeResult> {
  const flag = checkedKey(key);
  if (!flag) return BAD_FLAG;
  const token = await requireSessionToken();
  try {
    const { exception } = await api.acknowledge(token, flag);
    return { kind: "ok", exception };
  } catch (err) {
    return changeFailure(err);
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
  const token = await requireSessionToken();
  try {
    const { exception } = await api.changeStatus(token, flag, status, version);
    return { kind: "ok", exception };
  } catch (err) {
    return changeFailure(err);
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
  const token = await requireSessionToken();
  try {
    const { exception } = await api.addNote(token, flag, body);
    return { kind: "ok", exception };
  } catch (err) {
    return changeFailure(err);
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
  } catch {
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
  const token = await requireSessionToken();
  let failure: DemoResult;
  try {
    await api.startDemo(token);
    return { kind: "ok" };
  } catch (err) {
    failure = demoFailure(err);
  }
  // already_member reads as done: the user has a workspace, so nothing is removed.
  if (failure.kind === "ok") return failure;
  // Only a literal true counts: the argument comes from the browser.
  const accountRemoved = options?.discardOnFailure === true ? await discardCurrentDemoAccount() : false;
  return { ...failure, accountRemoved };
}

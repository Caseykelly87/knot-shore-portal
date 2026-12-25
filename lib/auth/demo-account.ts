/**
 * Removing a demo account that was made for a demo that then could not
 * start, so a refused visitor does not keep a sign-in account. Server
 * only: imported by the triage server actions, never by a client
 * component.
 *
 * Only the user of the current session is ever removed, and only when
 * every sign of a generated demo account holds (isGeneratedDemoAccount).
 * The owner's own account (a chosen username, not "demo_" and 16 hex
 * characters), or any account with a linked sign-in, an email address or
 * a phone number, is never touched.
 */

import { auth, clerkClient } from "@clerk/nextjs/server";
import { errorCode, logActionFailure } from "@/lib/triage-log";

/**
 * "demo_" and 16 lowercase hex characters, as demoUsername makes them
 * (lib/auth/demo-credentials.ts). In JavaScript, without the m flag, ^
 * and $ match only at the very start and end of the string, so this is a
 * full match: a trailing newline or anything else fails it.
 */
export const GENERATED_DEMO_USERNAME = /^demo_[0-9a-f]{16}$/;

/** The parts of a sign-in user this check reads. */
export type DemoAccountCandidate = {
  username: string | null | undefined;
  externalAccounts: readonly unknown[] | null | undefined;
  emailAddresses: readonly unknown[] | null | undefined;
  phoneNumbers: readonly unknown[] | null | undefined;
};

function isEmptyList(value: readonly unknown[] | null | undefined): boolean {
  return Array.isArray(value) && value.length === 0;
}

/**
 * True only for an account the demo button made: a generated username,
 * no linked sign-in (such as a social login), no email address and no phone
 * number. Anything missing or unexpected counts as not generated.
 */
export function isGeneratedDemoAccount(user: DemoAccountCandidate | null | undefined): boolean {
  if (!user) return false;
  const { username } = user;
  return (
    typeof username === "string" &&
    username.length === 21 &&
    GENERATED_DEMO_USERNAME.test(username) &&
    isEmptyList(user.externalAccounts) &&
    isEmptyList(user.emailAddresses) &&
    isEmptyList(user.phoneNumbers)
  );
}

/**
 * Deletes the current session's user when it is a generated demo
 * account. True when the account was deleted; false when there was no
 * session user, the account is not a generated demo account, or the
 * delete failed. Never throws. A failed lookup or delete writes one error
 * line with a code only (lib/triage-log.ts), nothing that names the user.
 */
export async function discardCurrentDemoAccount(): Promise<boolean> {
  try {
    const { userId } = await auth();
    if (!userId) return false;
    const client = await clerkClient();
    const user = await client.users.getUser(userId);
    if (user.id !== userId || !isGeneratedDemoAccount(user)) return false;
    await client.users.deleteUser(userId);
    return true;
  } catch (err) {
    // The error's message may carry the user's id, so only its status and class are logged.
    logActionFailure("start_demo", "cleanup", errorCode(err));
    return false;
  }
}

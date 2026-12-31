/**
 * The signed-in user's session token, for the portal server's calls to
 * the API's triage routes (lib/triage-api.ts). Server only: imported by
 * the triage pages and server actions, never by a client component.
 *
 * The proxy already answers 404 while triage is off and sends a
 * signed-out visitor to the sign-in page; this is the second check, for a
 * server action, a session that ended between the proxy and the render,
 * or a request the proxy let through to the sign-in page.
 */

import { auth } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SIGN_IN_PATH, isTriageEnabled } from "@/lib/auth/config";
import { AUTH_REASON_HEADER, authCode } from "@/lib/auth/auth-check";

/**
 * A 404 while triage is off, the same answer the proxy and the pages
 * give, so nothing past this line reaches the sign-in provider or the API.
 */
export function requireTriageEnabled(): void {
  if (!isTriageEnabled()) notFound();
}

/**
 * The session check's answer. When there is no session, reason is a
 * short code to log: "signed-out:" and the sign-in check's reason (for
 * example "signed-out:unexpected-error" when the secret key is wrong), or
 * "no-token" when the session gave no token.
 */
export type SessionCheck = { ok: true; token: string; userId: string } | { ok: false; reason: string };

async function signedOutReason(): Promise<string> {
  try {
    return `signed-out:${authCode((await headers()).get(AUTH_REASON_HEADER))}`;
  } catch {
    return "signed-out:none";
  }
}

/** The session token, or why there is none. Triage must be on. Never redirects. */
export async function checkSession(): Promise<SessionCheck> {
  requireTriageEnabled();
  const { userId, getToken } = await auth();
  if (!userId) return { ok: false, reason: await signedOutReason() };
  const token = await getToken();
  if (!token) return { ok: false, reason: "no-token" };
  return { ok: true, token, userId };
}

/**
 * The session token and the signed-in user's id, or a redirect to the
 * sign-in page when there is none. Triage must be on. The id comes from
 * the verified session itself, so knowing it costs no call to the
 * sign-in provider; pages use it to show the user's own actions as "you".
 */
export async function requireSession(): Promise<{ token: string; userId: string }> {
  const session = await checkSession();
  if (!session.ok) redirect(SIGN_IN_PATH);
  return { token: session.token, userId: session.userId };
}

/** The session token, or a redirect to the sign-in page when there is none. Triage must be on. */
export async function requireSessionToken(): Promise<string> {
  return (await requireSession()).token;
}

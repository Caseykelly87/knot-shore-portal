/**
 * The signed-in user's session token, for the portal server's calls to
 * the API's triage routes (lib/triage-api.ts). Server only: imported by
 * the triage pages and server actions, never by a client component.
 *
 * The proxy already answers 404 while triage is off and sends a
 * signed-out visitor to the sign-in page; this is the second check, for a
 * server action posted straight to the server (the proxy does not run on
 * every action post), a session that ended between the proxy and the
 * render, or a server action posted without one.
 */

import { auth } from "@clerk/nextjs/server";
import { notFound, redirect } from "next/navigation";
import { SIGN_IN_PATH, isTriageEnabled } from "@/lib/auth/config";

/**
 * A 404 while triage is off, the same answer the proxy and the pages
 * give, so nothing past this line reaches the sign-in provider or the API.
 */
export function requireTriageEnabled(): void {
  if (!isTriageEnabled()) notFound();
}

/** The session token, or a redirect to the sign-in page when there is none. Triage must be on. */
export async function requireSessionToken(): Promise<string> {
  requireTriageEnabled();
  const { userId, getToken } = await auth();
  if (!userId) redirect(SIGN_IN_PATH);
  const token = await getToken();
  if (!token) redirect(SIGN_IN_PATH);
  return token;
}

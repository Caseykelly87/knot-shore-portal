/**
 * The proxy (Next 16's name for middleware) runs on /triage and below
 * only: the matcher names no public route, so a public page never runs
 * it, never meets the sign-in library and stays as cached as before.
 *
 * Order, for each /triage request:
 *  1. Triage off (TRIAGE_ENABLED not "true"): 404, before the sign-in
 *     library is even set up, so builds and CI need no sign-in keys.
 *  2. A production request on another address than TRIAGE_ORIGIN: 308 to
 *     the same path on that origin (lib/auth/gate.ts).
 *  3. The sign-in check. Tokens are accepted only when minted for the
 *     canonical origin (or, off production, the request's own origin). A
 *     signed-out visit to any page but the sign-in page is sent to it.
 *
 * Every answer carries Cache-Control: private, no-store.
 *
 * When the sign-in check's verdict points at the portal's own settings
 * (lib/auth/auth-check.ts), such as "unexpected-error" from a wrong
 * CLERK_SECRET_KEY, one error line says so: every visitor is then signed
 * out, and nothing else on the server would say why.
 */

import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";
import { SIGN_IN_PATH, TRIAGE_CACHE_CONTROL, isSignInPath } from "@/lib/auth/config";
import { authorizedParties, gateTriageRequest } from "@/lib/auth/gate";
import { AUTH_REASON_HEADER, AUTH_STATUS_HEADER, authCode, isConfigurationProblem } from "@/lib/auth/auth-check";
import { logger } from "@/lib/logger";

export const config = {
  matcher: ["/triage/:path*"],
};

let signInCheck: NextMiddleware | undefined;

/** Built on the first request that needs it, so a disabled deployment never sets the library up. */
function getSignInCheck(): NextMiddleware {
  signInCheck ??= clerkMiddleware(
    async (auth, request) => {
      if (isSignInPath(request.nextUrl.pathname)) return;
      const { userId } = await auth();
      if (!userId) return NextResponse.redirect(new URL(SIGN_IN_PATH, request.url));
    },
    (request) => ({
      authorizedParties: authorizedParties(request.nextUrl),
      signInUrl: SIGN_IN_PATH,
      signUpUrl: SIGN_IN_PATH,
    }),
  );
  return signInCheck;
}

/** The response with the private, no-store Cache-Control, copied first if its headers are read-only. */
function keepPrivate(response: Response): Response {
  try {
    response.headers.set("Cache-Control", TRIAGE_CACHE_CONTROL);
    return response;
  } catch {
    const copy = new NextResponse(response.body, response);
    copy.headers.set("Cache-Control", TRIAGE_CACHE_CONTROL);
    return copy;
  }
}

/** One error line when the sign-in check failed because of the portal's settings. No path, token or user. */
function logConfigurationProblem(response: Response, method: string): void {
  const reason = response.headers.get(AUTH_REASON_HEADER);
  if (!isConfigurationProblem(reason)) return;
  logger.error(
    {
      event: "triage_auth_configuration_problem",
      auth_status: authCode(response.headers.get(AUTH_STATUS_HEADER)),
      auth_reason: authCode(reason),
      method,
    },
    "the sign-in check failed for a configuration reason; every visitor is signed out. Check CLERK_SECRET_KEY and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY in Vercel against the Clerk production instance",
  );
}

export default async function proxy(request: NextRequest, event: NextFetchEvent): Promise<Response> {
  const decision = gateTriageRequest(request.nextUrl);
  if (decision.kind === "not_found") {
    return keepPrivate(
      new NextResponse("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }),
    );
  }
  if (decision.kind === "redirect") {
    return keepPrivate(NextResponse.redirect(decision.location, 308));
  }
  const response = (await getSignInCheck()(request, event)) ?? NextResponse.next();
  logConfigurationProblem(response, request.method);
  return keepPrivate(response);
}

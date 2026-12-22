/**
 * What the proxy does with a /triage request before any sign-in check.
 * Pure, so the rules are tested without the sign-in library.
 *
 *  1. Triage off: 404. The sign-in library is never called.
 *  2. A production deployment reached on another address (the Vercel
 *     address, which keeps serving the public pages): 308 to the same
 *     path and query on the canonical origin. Previews and local work
 *     keep their own address.
 *  3. Otherwise the request goes on to the sign-in check.
 */

import {
  isProductionDeployment,
  isTriageEnabled,
  triageOrigin,
  type Env,
} from "@/lib/auth/config";

export type GateDecision =
  | { kind: "not_found" }
  | { kind: "redirect"; location: string }
  | { kind: "continue" };

export function gateTriageRequest(url: URL, env: Env = process.env): GateDecision {
  if (!isTriageEnabled(env)) return { kind: "not_found" };
  if (isProductionDeployment(env)) {
    const canonical = triageOrigin(env);
    if (url.origin !== canonical) {
      return { kind: "redirect", location: `${canonical}${url.pathname}${url.search}` };
    }
  }
  return { kind: "continue" };
}

/**
 * The origins a session token may have been minted for. Production
 * accepts the canonical origin only. A preview or local server also
 * accepts its own origin, since each preview has its own address and
 * signs in with the development instance.
 */
export function authorizedParties(url: URL, env: Env = process.env): string[] {
  const canonical = triageOrigin(env);
  if (isProductionDeployment(env) || url.origin === canonical) return [canonical];
  return [canonical, url.origin];
}

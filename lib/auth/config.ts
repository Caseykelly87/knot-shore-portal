/**
 * Settings of signed-in triage, read from the environment on every call.
 *
 * Triage is off unless TRIAGE_ENABLED is "true": then /triage answers 404
 * before anything signs a user in, so a build, CI and a fresh clone need
 * no sign-in keys. TRIAGE_ORIGIN is the one address the sign-in runs on in
 * production (the sign-in provider's production instance cannot run on a
 * *.vercel.app address).
 *
 * Pure: no sign-in library, no request, no cookie. Imported by proxy.ts,
 * the triage pages and the site header's layout.
 */

/** Where triage lives, and the path the proxy runs on. */
export const TRIAGE_PATH = "/triage";

/** The sign-in page; a signed-out visit to any other triage page is sent here. */
export const SIGN_IN_PATH = "/triage/sign-in";

/** The address triage runs on in production when TRIAGE_ORIGIN is unset or not a URL. */
export const DEFAULT_TRIAGE_ORIGIN = "https://knotshore.caseykelly.dev";

/** The Cache-Control every triage response carries: one user's view, never stored by a shared cache. */
export const TRIAGE_CACHE_CONTROL = "private, no-store";

export type Env = Record<string, string | undefined>;

export function isTriageEnabled(env: Env = process.env): boolean {
  return env.TRIAGE_ENABLED === "true";
}

/** The canonical origin (scheme, host and port) of triage, from TRIAGE_ORIGIN. */
export function triageOrigin(env: Env = process.env): string {
  const raw = env.TRIAGE_ORIGIN?.trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Not a URL: the default below.
    }
  }
  return DEFAULT_TRIAGE_ORIGIN;
}

/** True on a Vercel production deployment only; previews and local work keep their own address. */
export function isProductionDeployment(env: Env = process.env): boolean {
  return env.VERCEL_ENV === "production";
}

/** True for /triage and every path below it, and for nothing else. */
export function isTriagePath(pathname: string): boolean {
  return pathname === TRIAGE_PATH || pathname.startsWith(`${TRIAGE_PATH}/`);
}

/** True for the sign-in page and the steps of its flow below it, which a signed-out visitor may open. */
export function isSignInPath(pathname: string): boolean {
  return pathname === SIGN_IN_PATH || pathname.startsWith(`${SIGN_IN_PATH}/`);
}

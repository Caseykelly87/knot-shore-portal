/**
 * Reading the sign-in check's verdict. The sign-in library's middleware
 * puts its verdict on the response (and passes it on to the page or
 * server action as request headers): a status such as "signed-in" or
 * "signed-out", and a reason code. Pure: no sign-in library, no request.
 *
 * Most signed-out reasons are ordinary (no session yet, an expired
 * token). A few mean the portal itself is set up wrong, such as a secret
 * key that is not the instance's real key; those are logged as a
 * configuration problem (proxy.ts), because every visitor is then signed
 * out and nothing else says why.
 */

export const AUTH_STATUS_HEADER = "x-clerk-auth-status";
export const AUTH_REASON_HEADER = "x-clerk-auth-reason";

/**
 * Reasons that come from the portal's or the instance's settings, not
 * from the visitor. "unexpected-error" is what a wrong or abridged
 * CLERK_SECRET_KEY gives (Dec 2026 outage); the jwk ones a key that
 * cannot be fetched or does not match; the last two a token minted for
 * another address or instance.
 */
const CONFIGURATION_REASONS: ReadonlySet<string> = new Set([
  "unexpected-error",
  "secret-key-invalid",
  "jwk-failed-to-resolve",
  "jwk-kid-mismatch",
  "jwk-local-missing",
  "jwk-remote-failed-to-load",
  "jwk-remote-invalid",
  "jwk-remote-missing",
  "token-invalid-authorized-parties",
  "token-invalid-issuer",
]);

const CODE = /^[a-z0-9-]{1,64}$/;

/**
 * A header value as a short code safe to log: lowercase letters, digits
 * and dashes only, else "unknown"; empty or missing is "none". A reason
 * code never carries a token, a user id or a key.
 */
export function authCode(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (raw === "") return "none";
  return CODE.test(raw) ? raw : "unknown";
}

/** True when the reason points at the portal's or the instance's settings. */
export function isConfigurationProblem(reason: string | null | undefined): boolean {
  return CONFIGURATION_REASONS.has(authCode(reason));
}

/**
 * Two operating modes:
 *
 * - "offline" (default): the portal serves bundled JSON fixtures from
 *   the fixtures/ directory. No network, no upstream API needed. This is
 *   the demo mode that runs out of the box on a fresh clone.
 *
 * - "online": server loaders read the economic-data-api at API_BASE_URL
 *   directly, through Next's data cache, and the /api/* routes proxy it
 *   for external callers.
 *
 * The settings are read from the environment on every call. In practice
 * they are fixed for the life of a deployment: set API_MODE (and in
 * online mode API_BASE_URL) and restart to change them.
 */

export type ApiMode = "offline" | "online";

export function getApiMode(): ApiMode {
  const raw = process.env.API_MODE;
  if (raw === "online") return "online";
  return "offline";
}

/**
 * The API's base URL without trailing slashes, so callers can append a
 * path that starts with "/" whether or not API_BASE_URL ends in one.
 */
export function getUpstreamBaseUrl(): string {
  return (process.env.API_BASE_URL ?? "http://localhost:8000").replace(/\/+$/, "");
}

const DEFAULT_UPSTREAM_TIMEOUT_MS = 10_000;

/**
 * How long a proxied call to the upstream API may take before the
 * portal gives up and serves its fallback. API_TIMEOUT_MS overrides the
 * default of 10 seconds; anything that is not a positive number is
 * ignored.
 */
export function getUpstreamTimeoutMs(): number {
  const raw = Number(process.env.API_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_UPSTREAM_TIMEOUT_MS;
}

const DEFAULT_PAGE_REQUEST_TIMEOUT_MS = 5_000;

/**
 * Total time a page loader may wait on the upstream, across every
 * request it makes. Fixed rather than configurable: it is what keeps a
 * page render under 8 seconds against a cold API, with the rest left
 * for the fixture fallback and rendering.
 */
export const PAGE_UPSTREAM_BUDGET_MS = 7_000;

/**
 * How long one page-loader request to the upstream may take.
 * API_PAGE_TIMEOUT_MS overrides the default of 5 seconds; values that are
 * not positive numbers are ignored, and no request may outlast what is
 * left of PAGE_UPSTREAM_BUDGET_MS.
 */
export function getPageRequestTimeoutMs(): number {
  const raw = Number(process.env.API_PAGE_TIMEOUT_MS);
  const value = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PAGE_REQUEST_TIMEOUT_MS;
  return Math.min(value, PAGE_UPSTREAM_BUDGET_MS);
}

/**
 * Seconds a page rendered from the portal's fixtures, because the
 * upstream failed, stays cached before Next renders it again. Short, so a
 * brief outage does not pin the fixtures in place until the next
 * pipeline run.
 */
export const FALLBACK_RETRY_SECONDS = 300;

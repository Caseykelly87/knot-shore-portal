/**
 * Two operating modes:
 *
 * - "offline" (default): the portal serves bundled JSON fixtures from
 *   the fixtures/ directory. No network, no upstream API needed. This is
 *   the demo mode that runs out of the box on a fresh clone.
 *
 * - "online": the portal proxies api calls to a running upstream
 *   economic-data-api instance at API_BASE_URL.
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

export function getUpstreamBaseUrl(): string {
  return process.env.API_BASE_URL ?? "http://localhost:8000";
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

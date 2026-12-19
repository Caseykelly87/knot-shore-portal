/**
 * Wakes the API before a Vercel build prerenders its pages.
 *
 * The API runs on Cloud Run with one instance and scales to zero. When
 * the build's static generation meets it cold, the first page requests
 * queue behind the instance's start and Cloud Run can answer them with its
 * own 500, so those pages are built from the portal's fixtures. Asking
 * /health first, and waiting until it answers 200, starts the instance
 * and the Neon database before `next build` runs: /health reads the
 * database.
 *
 * The wait is bounded. After WAKE_MAX_MS the wake gives up, says why and
 * lets the build go on; whether a build with fixture pages may be
 * published is decided after the build (lib/deploy/build-check.ts). The
 * wake never fails the build itself.
 */

/** The longest the wake waits for /health to answer 200. */
export const WAKE_MAX_MS = 60_000;

/** The longest one /health request may take; a cold start is about 12 seconds. */
export const WAKE_REQUEST_TIMEOUT_MS = 20_000;

/** The wait between requests, unless a 503 names another in Retry-After. */
export const WAKE_INTERVAL_MS = 2_000;

export interface WakeDeps {
  /** GET the URL, giving up after timeoutMs (the caller aborts the request). */
  fetch: (url: string, timeoutMs: number) => Promise<Response>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

export interface WakeResult {
  awake: boolean;
  /** One plain sentence for the build log. */
  message: string;
}

function seconds(ms: number): string {
  return `${Math.round(ms / 100) / 10} s`;
}

/** Retry-After in milliseconds, for the seconds form only. */
function retryAfterMs(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value.trim())) return null;
  return Number(value.trim()) * 1000;
}

function describeError(err: unknown, timeoutMs: number): string {
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return `no answer within ${seconds(timeoutMs)}`;
  }
  return `no answer (${err instanceof Error ? err.message : String(err)})`;
}

/**
 * Ask `${baseUrl}/health` until it answers 200 or WAKE_MAX_MS has passed.
 * Each request may take WAKE_REQUEST_TIMEOUT_MS, or what is left of the
 * wait if that is less.
 */
export async function wakeApi(baseUrl: string, deps: WakeDeps): Promise<WakeResult> {
  const url = `${baseUrl.replace(/\/+$/, "")}/health`;
  const started = deps.now();
  const deadline = started + WAKE_MAX_MS;
  let requests = 0;
  let last = "no request was sent";

  for (;;) {
    const left = deadline - deps.now();
    if (left <= 0) break;
    const timeoutMs = Math.min(WAKE_REQUEST_TIMEOUT_MS, left);
    let waitMs = WAKE_INTERVAL_MS;
    requests += 1;
    try {
      const res = await deps.fetch(url, timeoutMs);
      await res.arrayBuffer().catch(() => undefined);
      if (res.status === 200) {
        return {
          awake: true,
          message: `the API answered /health after ${seconds(deps.now() - started)} (${requests} ${
            requests === 1 ? "request" : "requests"
          })`,
        };
      }
      last = `status ${res.status}`;
      const retryAfter = res.status === 503 ? retryAfterMs(res.headers.get("retry-after")) : null;
      if (retryAfter !== null) waitMs = retryAfter;
    } catch (err) {
      last = describeError(err, timeoutMs);
    }
    const remaining = deadline - deps.now();
    if (remaining <= 0) break;
    await deps.sleep(Math.min(waitMs, remaining));
  }

  return {
    awake: false,
    message:
      `gave up after ${seconds(deps.now() - started)}: the API's /health did not answer 200 ` +
      `in ${requests} ${requests === 1 ? "request" : "requests"} (last: ${last}). The build goes on; ` +
      "pages the API cannot serve are built from the portal's fixtures, and on production the " +
      "page check after the build stops the deploy unless PUBLISH_FIXTURE_PAGES is true",
  };
}

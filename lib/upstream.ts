/**
 * Server-side client for page loaders in online mode.
 *
 * Loaders call the economic-data-api at API_BASE_URL directly. What is
 * cached is the validated result, not the raw response: fetch, parse
 * and validate run inside unstable_cache under one shared tag, so a page
 * rendered from it stays cached until the revalidate route clears that
 * tag after a pipeline run, while a malformed or wrong-shape body throws
 * and is never stored. An answer the API served from its own fixtures
 * (freshness source "fixture") is used but not cached, and the page that
 * used it is kept for FALLBACK_RETRY_SECONDS only. Nothing here reads
 * the incoming request, so data pages can be prerendered.
 *
 * Each page load gets one time budget shared by all of its requests.
 * A request may take at most getPageRequestTimeoutMs() and never more
 * than what is left of the budget, so a page that makes two requests in
 * a row still stops waiting after PAGE_UPSTREAM_BUDGET_MS.
 *
 * A busy database makes the API answer 503 with Retry-After. The request
 * is then tried once more after that wait, if the wait plus a second for
 * the answer still fits the budget; otherwise it fails at once.
 *
 * Cloud Run answers 500 itself when a request waited too long for an
 * instance, which happens while the API's only instance is starting
 * cold. That answer never reached the API, so it has no X-Request-ID
 * header: the API's middleware sets one on every answer it sends, 500s
 * included. A 500 without the header is tried once more after
 * PLATFORM_ABORT_WAIT_MS, under the same budget rule, unless its body is
 * uvicorn's plain "Internal Server Error", which comes from the API
 * process itself. Any other 500 fails at once.
 */

import { unstable_cache } from "next/cache";
import {
  FALLBACK_RETRY_SECONDS,
  getPageRequestTimeoutMs,
  getUpstreamBaseUrl,
  PAGE_UPSTREAM_BUDGET_MS,
} from "@/lib/api-mode";
import { NotFoundError } from "@/lib/errors";

/** The cache tag on every upstream response a page is built from. */
export const DATA_CACHE_TAG = "knot-shore-data";

/** The upstream could not answer: unreachable, too slow, an error status or bad JSON. */
export class UpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamError";
  }
}

export interface UpstreamBudget {
  /** Epoch milliseconds after which no request may still be waiting. */
  deadline: number;
}

export function createUpstreamBudget(totalMs: number = PAGE_UPSTREAM_BUDGET_MS): UpstreamBudget {
  return { deadline: Date.now() + totalMs };
}

export interface UpstreamFetchOptions {
  /**
   * The path names one entity (a store or a department). A 404 or 422
   * then means the entity does not exist and becomes NotFoundError
   * instead of an upstream failure.
   */
  entity?: boolean;
  /** Throws UpstreamError when the body is not what the page expects. */
  validate?: (body: unknown) => void;
}

export function upstreamUrl(path: string): string {
  return `${getUpstreamBaseUrl()}${path}`;
}

/** Time to leave for the retried request itself. */
const RETRY_ANSWER_MS = 1_000;

/** Wait before retrying a 500 that Cloud Run sent on the API's behalf. */
export const PLATFORM_ABORT_WAIT_MS = 1_000;

/** The body uvicorn sends with a 500 raised inside the API process. */
const UVICORN_500_BODY = "Internal Server Error";

/** Cloud Run answered 500 itself; the request never reached the API. */
class PlatformAbortError extends UpstreamError {}

class BusyUpstreamError extends UpstreamError {
  constructor(
    message: string,
    readonly retryAfterMs: number | null,
  ) {
    super(message);
  }
}

/**
 * Retry-After in milliseconds, or null when the header is absent, empty or
 * not a number of seconds. Number() reads a missing or empty header as 0,
 * which would retry at once, so the header is checked first.
 */
function retryAfterMs(res: Response): number | null {
  const raw = res.headers.get("retry-after");
  if (raw === null || raw.trim() === "") return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** An answer to use for this render but not to cache. */
class UncachedAnswer extends Error {
  constructor(readonly body: unknown) {
    super("upstream answered from its own fixtures");
  }
}

function servedFromApiFixtures(path: string, body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const block = path === "/freshness" ? body : (body as { freshness?: unknown }).freshness;
  return !!block && typeof block === "object" && (block as { source?: unknown }).source === "fixture";
}

function isOutsideNext(err: unknown): boolean {
  return err instanceof Error && err.message.includes("incrementalCache missing");
}

/**
 * Runs fn through unstable_cache under the data tag. Outside a Next
 * server (tests, scripts) there is no cache, and fn runs directly.
 */
async function cachedUnderDataTag<T>(key: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await unstable_cache(fn, ["knot-shore-upstream", key], { tags: [DATA_CACHE_TAG] })();
  } catch (err) {
    if (isOutsideNext(err)) return fn();
    throw err;
  }
}

/**
 * Lowers the lifetime of the page being rendered to
 * FALLBACK_RETRY_SECONDS. unstable_cache with a revalidate time does
 * that for the page that calls it; the cached value itself is unused.
 * Outside a Next render there is no page to mark.
 */
export async function shortenPageLifetime(): Promise<void> {
  try {
    await unstable_cache(async () => true, ["portal-fixture-fallback"], {
      revalidate: FALLBACK_RETRY_SECONDS,
    })();
  } catch {
    // No render in progress.
  }
}

/**
 * API requests in flight, by path. Next 14.2 rendered a prerendered page
 * twice when it regenerated it, and the two renders ran at the same time,
 * so both missed unstable_cache. Not rechecked on Next 16; the sharing
 * costs nothing, so it stays. Each render still goes through
 * unstable_cache (that is what tags its page), but they share the one API
 * request, as Next's own fetch cache did. An entry is removed as soon as
 * its request settles, so nothing is kept here.
 */
const inFlight = new Map<string, Promise<unknown>>();

function shared<T>(path: string, run: () => Promise<T>): Promise<T> {
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T>;
  const result = run().finally(() => inFlight.delete(path));
  inFlight.set(path, result);
  return result;
}

export async function fetchUpstreamJson<T>(
  path: string,
  budget: UpstreamBudget,
  options: UpstreamFetchOptions = {},
): Promise<T> {
  try {
    return await cachedUnderDataTag(path, () =>
      shared(path, async () => {
        const body = await fetchWithRetry<T>(path, budget, options);
        options.validate?.(body);
        if (servedFromApiFixtures(path, body)) throw new UncachedAnswer(body);
        return body;
      }),
    );
  } catch (err) {
    if (!(err instanceof UncachedAnswer)) throw err;
    await shortenPageLifetime();
    return err.body as T;
  }
}

async function fetchWithRetry<T>(
  path: string,
  budget: UpstreamBudget,
  options: UpstreamFetchOptions,
): Promise<T> {
  try {
    return await fetchOnce<T>(path, budget, options);
  } catch (err) {
    const waitMs =
      err instanceof PlatformAbortError
        ? PLATFORM_ABORT_WAIT_MS
        : err instanceof BusyUpstreamError
          ? err.retryAfterMs
          : null;
    if (waitMs === null) throw err;
    if (Date.now() + waitMs + RETRY_ANSWER_MS > budget.deadline) throw err;
    await sleep(waitMs);
    return fetchOnce<T>(path, budget, options);
  }
}

async function fetchOnce<T>(
  path: string,
  budget: UpstreamBudget,
  options: UpstreamFetchOptions,
): Promise<T> {
  const remaining = budget.deadline - Date.now();
  if (remaining <= 0) {
    throw new UpstreamError(`no time left in the page budget for ${path}`);
  }
  const timeoutMs = Math.min(getPageRequestTimeoutMs(), remaining);

  // A timer of our own rather than AbortSignal.timeout, so the bound is
  // the same under test clocks as in production.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  let body: unknown;
  try {
    // No cache option: inside unstable_cache Next runs fetches with
    // fetchCache "force-no-store", so the raw response is never cached,
    // and an explicit no-store would make a static page dynamic.
    res = await fetch(upstreamUrl(path), { signal: controller.signal });
    if (options.entity && (res.status === 404 || res.status === 422)) {
      throw new NotFoundError(`upstream has no entity at ${path}`);
    }
    if (res.status === 503) {
      throw new BusyUpstreamError(`upstream answered 503 for ${path}`, retryAfterMs(res));
    }
    if (res.status === 500 && !res.headers.has("x-request-id")) {
      const text = await res.text();
      if (text.trim() !== UVICORN_500_BODY) {
        throw new PlatformAbortError(`upstream answered 500 without X-Request-ID for ${path}`);
      }
    }
    if (!res.ok) {
      throw new UpstreamError(`upstream answered ${res.status} for ${path}`);
    }
    body = await res.json();
  } catch (err) {
    if (err instanceof NotFoundError || err instanceof UpstreamError) throw err;
    if (controller.signal.aborted) {
      throw new UpstreamError(`upstream did not answer ${path} within ${timeoutMs} ms`);
    }
    throw new UpstreamError(
      `upstream request for ${path} failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    clearTimeout(timer);
  }
  return body as T;
}

/**
 * Like fetchUpstreamJson, for a page whose answer must not wait for the
 * next pipeline run: the validated answer is cached under the data tag
 * (so the revalidate route still clears it) and also for at most
 * `seconds`, which also caps the lifetime of the page that reads it. A
 * failed request throws and nothing is cached.
 */
export async function fetchUpstreamJsonFresh<T>(
  path: string,
  budget: UpstreamBudget,
  seconds: number,
  options: UpstreamFetchOptions = {},
): Promise<T> {
  const run = () =>
    shared(`${path}#fresh`, async () => {
      const body = await fetchWithRetry<T>(path, budget, options);
      options.validate?.(body);
      return body;
    });
  try {
    return await unstable_cache(run, ["knot-shore-upstream-fresh", path], {
      tags: [DATA_CACHE_TAG],
      revalidate: seconds,
    })();
  } catch (err) {
    if (isOutsideNext(err)) return run();
    throw err;
  }
}

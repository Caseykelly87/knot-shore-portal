/**
 * Server-side client for page loaders in online mode.
 *
 * Loaders call the economic-data-api at API_BASE_URL directly. Every
 * response goes through Next's data cache under one shared tag, so a
 * page rendered from it stays cached until the revalidate route clears
 * that tag after a pipeline run. Nothing here reads the incoming
 * request: no headers(), no per-request header on the fetch (a header
 * is part of Next's cache key), so data pages can be prerendered.
 *
 * Each page load gets one time budget shared by all of its requests.
 * A request may take at most getPageRequestTimeoutMs() and never more
 * than what is left of the budget, so a page that makes two requests in
 * a row still stops waiting after PAGE_UPSTREAM_BUDGET_MS.
 *
 * A busy database makes the API answer 503 with Retry-After. The request
 * is then tried once more after that wait, if the wait plus a second for
 * the answer still fits the budget; otherwise it fails at once. Next's
 * data cache stores only 200 responses, so an error answer is never
 * cached.
 */

import {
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
}

export function upstreamUrl(path: string): string {
  return `${getUpstreamBaseUrl().replace(/\/+$/, "")}${path}`;
}

/** Time to leave for the retried request itself. */
const RETRY_ANSWER_MS = 1_000;

class BusyUpstreamError extends UpstreamError {
  constructor(
    message: string,
    readonly retryAfterMs: number | null,
  ) {
    super(message);
  }
}

function retryAfterMs(res: Response): number | null {
  const seconds = Number(res.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchUpstreamJson<T>(
  path: string,
  budget: UpstreamBudget,
  options: UpstreamFetchOptions = {},
): Promise<T> {
  try {
    return await fetchOnce<T>(path, budget, options);
  } catch (err) {
    if (!(err instanceof BusyUpstreamError) || err.retryAfterMs === null) throw err;
    if (Date.now() + err.retryAfterMs + RETRY_ANSWER_MS > budget.deadline) throw err;
    await sleep(err.retryAfterMs);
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
    res = await fetch(upstreamUrl(path), {
      cache: "force-cache",
      next: { tags: [DATA_CACHE_TAG] },
      signal: controller.signal,
    });
    if (options.entity && (res.status === 404 || res.status === 422)) {
      throw new NotFoundError(`upstream has no entity at ${path}`);
    }
    if (res.status === 503) {
      throw new BusyUpstreamError(`upstream answered 503 for ${path}`, retryAfterMs(res));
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

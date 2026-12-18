/**
 * The read-only check after each production deploy. It reads every
 * prerendered data page from the production address once, without
 * revalidating anything, and reports any page that says it was built
 * from fixtures. It changes nothing on the site; the GitHub workflow
 * .github/workflows/deploy-check.yml runs it when Vercel reports a
 * production deployment.
 *
 * The pages are the build's own list (PAGES_TO_WARM) without
 * /exceptions, which renders on each request and so is never published
 * from a build.
 *
 * Reading a page does not repair it: a fixture page younger than 5
 * minutes is served from the cache, and an older one is served once more
 * while Next renders it again, so the check sees the page as published.
 */

import { PAGES_TO_WARM } from "../warm-pages";
import { describeSources, pageVerdict, readPageSources, type PageSource } from "./page-source";

export const DEPLOY_CHECK_PAGES: readonly string[] = PAGES_TO_WARM.filter((p) => p !== "/exceptions");

/** Pages read at once. */
export const DEPLOY_CHECK_CONCURRENCY = 4;

/** The longest one page request may take. */
export const DEPLOY_CHECK_REQUEST_TIMEOUT_MS = 30_000;

/** Waits before reading a page again after no answer, 502 or 504. */
export const DEPLOY_CHECK_RETRY_DELAYS_MS = [5_000, 10_000, 20_000];

const TRANSIENT_STATUSES = new Set([502, 504]);

export interface DeployCheckDeps {
  /** GET the URL, giving up after timeoutMs (the caller aborts the request). */
  fetch: (url: string, timeoutMs: number) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
}

export interface PageReading {
  path: string;
  /** The HTTP status, or null when no answer came. */
  status: number | null;
  sources: PageSource[];
  /** Why no answer came, for the log. */
  error?: string;
}

/** One page, read again only after no answer, 502 or 504. */
export async function readDeployedPage(portalUrl: string, path: string, deps: DeployCheckDeps): Promise<PageReading> {
  const url = `${portalUrl.replace(/\/+$/, "")}${path}`;
  let reading: PageReading = { path, status: null, sources: [] };
  for (let attempt = 0; attempt <= DEPLOY_CHECK_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      const res = await deps.fetch(url, DEPLOY_CHECK_REQUEST_TIMEOUT_MS);
      const html = await res.text();
      reading = { path, status: res.status, sources: res.status === 200 ? readPageSources(html) : [] };
      if (!TRANSIENT_STATUSES.has(res.status)) return reading;
    } catch (err) {
      reading = { path, status: null, sources: [], error: err instanceof Error ? err.message : String(err) };
    }
    if (attempt < DEPLOY_CHECK_RETRY_DELAYS_MS.length) await deps.sleep(DEPLOY_CHECK_RETRY_DELAYS_MS[attempt]);
  }
  return reading;
}

function describe(reading: PageReading): string {
  if (reading.status === null) return `no answer${reading.error ? ` (${reading.error})` : ""}`;
  if (reading.status !== 200) return `status ${reading.status}`;
  return describeSources(reading.sources);
}

export interface DeployCheckOutcome {
  ok: boolean;
  lines: string[];
}

export async function checkDeployedPages(
  portalUrl: string,
  deps: DeployCheckDeps,
  pages: readonly string[] = DEPLOY_CHECK_PAGES,
): Promise<DeployCheckOutcome> {
  const readings: PageReading[] = new Array(pages.length);
  let next = 0;
  const worker = async () => {
    while (next < pages.length) {
      const index = next;
      next += 1;
      readings[index] = await readDeployedPage(portalUrl, pages[index], deps);
    }
  };
  await Promise.all(Array.from({ length: Math.min(DEPLOY_CHECK_CONCURRENCY, pages.length) }, worker));

  const lines = readings.map((r) => `page ${r.path}: ${describe(r)}`);
  const fixture = readings.filter((r) => r.status === 200 && pageVerdict(r.sources) === "fixture");
  const broken = readings.filter((r) => r.status !== 200 || pageVerdict(r.sources) === "unmarked");

  if (fixture.length === 0 && broken.length === 0) {
    lines.push(`All ${readings.length} prerendered data pages at ${portalUrl} come from the database.`);
    return { ok: true, lines };
  }
  if (fixture.length > 0) {
    lines.push(
      `${fixture.length} of ${readings.length} pages at ${portalUrl} were built from fixtures, not the database: ` +
        `${fixture.map((r) => r.path).join(", ")}.`,
    );
  }
  if (broken.length > 0) {
    lines.push(
      `${broken.length} of ${readings.length} pages could not be read as data pages: ` +
        `${broken.map((r) => `${r.path} (${describe(r)})`).join("; ")}.`,
    );
  }
  return { ok: false, lines };
}

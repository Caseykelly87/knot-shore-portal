import { describe, it, expect } from "vitest";
import {
  DEPLOY_CHECK_CONCURRENCY,
  DEPLOY_CHECK_REQUEST_TIMEOUT_MS,
  DEPLOY_CHECK_RETRY_DELAYS_MS,
  checkDeployedPages,
  readDeployedPage,
  type DeployCheckDeps,
} from "@/lib/deploy/deployed-pages";
import { PRERENDERED_DATA_PAGES } from "@/lib/deploy/prerendered-pages";
import { PAGES_TO_WARM } from "@/lib/warm-pages";

const html = (source: string, through = source === "database" ? "2026-12-17" : "2025-12-31") =>
  `<main><div data-testid="data-freshness" data-source="${source}" data-through="${through}"></div></main>`;

type Answer = { status: number; body?: string } | "no answer";

/** Answers per path, in order; the last answer for a path repeats. */
function site(answers: Record<string, Answer[]>, fallback: Answer = { status: 200, body: html("database") }) {
  const calls: Array<{ url: string; timeoutMs: number }> = [];
  const sleeps: number[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const seen = new Map<string, number>();
  const deps: DeployCheckDeps = {
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetch: async (url, timeoutMs) => {
      calls.push({ url, timeoutMs });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      const path = new URL(url).pathname;
      const list = answers[path] ?? [fallback];
      const n = seen.get(path) ?? 0;
      seen.set(path, n + 1);
      const answer = list[Math.min(n, list.length - 1)];
      if (answer === "no answer") throw new TypeError("fetch failed");
      return new Response(answer.body ?? "", { status: answer.status });
    },
  };
  return { deps, calls, sleeps, maxInFlight: () => maxInFlight };
}

describe("PRERENDERED_DATA_PAGES", () => {
  it("is the build's warm list without /exceptions, which renders on each request", () => {
    expect(PRERENDERED_DATA_PAGES).toEqual(PAGES_TO_WARM.filter((p) => p !== "/exceptions"));
    expect(PRERENDERED_DATA_PAGES).toContain("/");
    expect(PRERENDERED_DATA_PAGES).not.toContain("/exceptions");
  });
});

describe("readDeployedPage", () => {
  it("reads a page once when it answers", async () => {
    const s = site({});
    const reading = await readDeployedPage("https://portal.example.test/", "/stores", s.deps);
    expect(reading).toEqual({ path: "/stores", status: 200, sources: [{ source: "database", through: "2026-12-17" }] });
    expect(s.calls).toEqual([{ url: "https://portal.example.test/stores", timeoutMs: DEPLOY_CHECK_REQUEST_TIMEOUT_MS }]);
    expect(s.sleeps).toEqual([]);
  });

  it("reads again after no answer, 502 or 504, with growing waits", async () => {
    const s = site({ "/": ["no answer", { status: 502 }, { status: 504 }, { status: 200, body: html("database") }] });
    const reading = await readDeployedPage("https://portal.example.test", "/", s.deps);
    expect(reading.status).toBe(200);
    expect(s.sleeps).toEqual(DEPLOY_CHECK_RETRY_DELAYS_MS);
  });

  it("does not read again after any other status", async () => {
    const s = site({ "/": [{ status: 404 }] });
    const reading = await readDeployedPage("https://portal.example.test", "/", s.deps);
    expect(reading).toEqual({ path: "/", status: 404, sources: [] });
    expect(s.calls).toHaveLength(1);
  });

  it("stops after the last wait and keeps why", async () => {
    const s = site({ "/": ["no answer"] });
    const reading = await readDeployedPage("https://portal.example.test", "/", s.deps);
    expect(reading).toEqual({ path: "/", status: null, sources: [], error: "fetch failed" });
    expect(s.calls).toHaveLength(DEPLOY_CHECK_RETRY_DELAYS_MS.length + 1);
  });
});

describe("checkDeployedPages", () => {
  const PAGES = ["/", "/stores", "/stores/1", "/about/detection-quality"];

  it("passes when every page came from the database", async () => {
    const s = site({});
    const outcome = await checkDeployedPages("https://portal.example.test", s.deps, PAGES);
    expect(outcome.ok).toBe(true);
    expect(outcome.lines).toEqual([
      "page /: database through 2026-12-17",
      "page /stores: database through 2026-12-17",
      "page /stores/1: database through 2026-12-17",
      "page /about/detection-quality: database through 2026-12-17",
      "All 4 prerendered data pages at https://portal.example.test come from the database.",
    ]);
  });

  it("fails and names each page built from fixtures", async () => {
    const s = site({
      "/": [{ status: 200, body: html("portal-fixture") }],
      "/about/detection-quality": [{ status: 200, body: html("portal-fixture") }],
    });
    const outcome = await checkDeployedPages("https://portal.example.test", s.deps, PAGES);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines).toContain("page /: portal-fixture through 2025-12-31");
    expect(outcome.lines.at(-1)).toBe(
      "2 of 4 pages at https://portal.example.test were built from fixtures, not the database: /, /about/detection-quality.",
    );
  });

  it("fails on a page that cannot be read or carries no freshness element", async () => {
    const s = site({ "/stores": [{ status: 500 }], "/stores/1": [{ status: 200, body: "<main></main>" }] });
    const outcome = await checkDeployedPages("https://portal.example.test", s.deps, PAGES);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines.at(-1)).toBe(
      "2 of 4 pages could not be read as data pages: /stores (status 500); /stores/1 (no element with data-source).",
    );
  });

  it("names a page that never answered", async () => {
    const s = site({ "/": ["no answer"] });
    const outcome = await checkDeployedPages("https://portal.example.test", s.deps, ["/"]);
    expect(outcome.lines[0]).toBe("page /: no answer (fetch failed)");
  });

  it("reads at most DEPLOY_CHECK_CONCURRENCY pages at once and every page once", async () => {
    const s = site({});
    const outcome = await checkDeployedPages("https://portal.example.test", s.deps);
    expect(outcome.ok).toBe(true);
    expect(s.calls).toHaveLength(PRERENDERED_DATA_PAGES.length);
    expect(s.maxInFlight()).toBe(DEPLOY_CHECK_CONCURRENCY);
  });
});

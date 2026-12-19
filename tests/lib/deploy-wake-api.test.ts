import { describe, it, expect } from "vitest";
import {
  WAKE_INTERVAL_MS,
  WAKE_MAX_MS,
  WAKE_REQUEST_TIMEOUT_MS,
  wakeApi,
  type WakeDeps,
} from "@/lib/deploy/wake-api";

type Step =
  | { status: number; headers?: Record<string, string>; takesMs?: number }
  | { error: "timeout" | "refused"; takesMs?: number };

/**
 * A clock that moves only when a request takes time or the wake sleeps.
 * The steps answer in order; the last one repeats.
 */
function harness(steps: Step[]) {
  const start = 1_000_000;
  let now = start;
  const requests: Array<{ url: string; timeoutMs: number }> = [];
  const sleeps: number[] = [];
  const deps: WakeDeps = {
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
    fetch: async (url, timeoutMs) => {
      const step = steps[Math.min(requests.length, steps.length - 1)];
      requests.push({ url, timeoutMs });
      if ("error" in step && step.error === "timeout") {
        now += step.takesMs ?? timeoutMs;
        throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
      }
      now += step.takesMs ?? 50;
      if ("error" in step) throw new TypeError("fetch failed");
      return new Response("{}", { status: step.status, headers: step.headers });
    },
  };
  return { deps, requests, sleeps, elapsed: () => now - start };
}

describe("wakeApi", () => {
  it("stops at the first 200 from /health", async () => {
    const h = harness([{ status: 200 }]);
    const result = await wakeApi("https://api.example.test/", h.deps);
    expect(result).toEqual({ awake: true, message: "the API answered /health after 0.1 s (1 request)" });
    expect(h.requests).toEqual([{ url: "https://api.example.test/health", timeoutMs: WAKE_REQUEST_TIMEOUT_MS }]);
    expect(h.sleeps).toEqual([]);
  });

  it("waits out a cold start: no answer in time, then 200", async () => {
    const h = harness([{ error: "timeout" }, { status: 200, takesMs: 1_500 }]);
    const result = await wakeApi("https://api.example.test", h.deps);
    expect(result.awake).toBe(true);
    expect(h.sleeps).toEqual([WAKE_INTERVAL_MS]);
    expect(result.message).toBe("the API answered /health after 23.5 s (2 requests)");
  });

  it("waits as long as a 503's Retry-After asks", async () => {
    const h = harness([{ status: 503, headers: { "Retry-After": "5" } }, { status: 200 }]);
    await wakeApi("https://api.example.test", h.deps);
    expect(h.sleeps).toEqual([5_000]);
  });

  it("keeps the usual wait for a 503 without Retry-After and for any other status", async () => {
    const h = harness([{ status: 503 }, { status: 500 }, { status: 200 }]);
    await wakeApi("https://api.example.test", h.deps);
    expect(h.sleeps).toEqual([WAKE_INTERVAL_MS, WAKE_INTERVAL_MS]);
  });

  it("gives up after WAKE_MAX_MS and says why, without throwing", async () => {
    const h = harness([{ status: 500 }]);
    const result = await wakeApi("https://api.example.test", h.deps);
    expect(result.awake).toBe(false);
    expect(h.elapsed()).toBe(WAKE_MAX_MS);
    expect(result.message).toMatch(
      /^gave up after 60 s: the API's \/health did not answer 200 in \d+ requests \(last: status 500\)\. The build goes on;/,
    );
    expect(result.message).toContain("PUBLISH_FIXTURE_PAGES");
  });

  it("never lets a request outlast the bound", async () => {
    // Each request uses its whole timeout: 20 s, 20 s, then only what is left.
    const h = harness([{ error: "timeout" }]);
    const result = await wakeApi("https://api.example.test", h.deps);
    expect(result.awake).toBe(false);
    expect(h.requests.map((r) => r.timeoutMs)).toEqual([20_000, 20_000, 16_000]);
    expect(h.elapsed()).toBe(WAKE_MAX_MS);
    expect(result.message).toContain("last: no answer within 16 s");
  });

  it("names a refused connection", async () => {
    const h = harness([{ error: "refused" }]);
    const result = await wakeApi("https://api.example.test", h.deps);
    expect(result.message).toContain("last: no answer (fetch failed)");
  });
});

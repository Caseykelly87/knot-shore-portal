import { describe, it, expect, afterEach, vi } from "vitest";
import {
  DATA_CACHE_TAG,
  UpstreamError,
  createUpstreamBudget,
  fetchUpstreamJson,
} from "@/lib/upstream";
import { NotFoundError } from "@/lib/errors";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

/** A fetch that never answers on its own and rejects when aborted. */
function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchUpstreamJson", () => {
  it("calls the API directly and caches the response under the shared tag", async () => {
    vi.stubEnv("API_BASE_URL", "http://api.test/");
    const fetchMock = vi.fn().mockResolvedValue(json({ ok: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    const body = await fetchUpstreamJson("/summary/stores", createUpstreamBudget());

    expect(body).toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/summary/stores");
    expect(init.cache).toBe("force-cache");
    expect(init.next).toEqual({ tags: [DATA_CACHE_TAG] });
    // A request header would become part of Next's cache key and, for a
    // request id, make every render a cache miss.
    expect(init.headers).toBeUndefined();
  });

  it("treats a 404 or 422 for an entity as not found", async () => {
    for (const status of [404, 422]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "x" }, status)));
      await expect(
        fetchUpstreamJson("/summary/stores/99", createUpstreamBudget(), { entity: true }),
      ).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  it("treats a 404 on an aggregate endpoint as an upstream failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ detail: "Not Found" }, 404)));
    await expect(
      fetchUpstreamJson("/summary/dashboard", createUpstreamBudget()),
    ).rejects.toBeInstanceOf(UpstreamError);
  });

  it("turns error statuses, network errors and bad JSON into UpstreamError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({}, 500)));
    await expect(fetchUpstreamJson("/x", createUpstreamBudget())).rejects.toBeInstanceOf(UpstreamError);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(fetchUpstreamJson("/x", createUpstreamBudget())).rejects.toBeInstanceOf(UpstreamError);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 200 })));
    await expect(fetchUpstreamJson("/x", createUpstreamBudget())).rejects.toBeInstanceOf(UpstreamError);
  });

  it("gives up on one request after the per-request timeout", async () => {
    vi.useFakeTimers();
    vi.stubEnv("API_PAGE_TIMEOUT_MS", "2000");
    vi.stubGlobal("fetch", hangingFetch());

    const pending = fetchUpstreamJson("/x", createUpstreamBudget(7000));
    const outcome = expect(pending).rejects.toThrow("within 2000 ms");
    await vi.advanceTimersByTimeAsync(2000);
    await outcome;
  });

  it("never waits past what is left of the page budget", async () => {
    vi.useFakeTimers();
    vi.stubEnv("API_PAGE_TIMEOUT_MS", "5000");
    vi.stubGlobal("fetch", hangingFetch());
    const budget = createUpstreamBudget(7000);

    // A first request used 6 seconds of the budget.
    await vi.advanceTimersByTimeAsync(6000);
    const pending = fetchUpstreamJson("/x", budget);
    const outcome = expect(pending).rejects.toThrow("within 1000 ms");
    await vi.advanceTimersByTimeAsync(1000);
    await outcome;

    await expect(fetchUpstreamJson("/y", budget)).rejects.toThrow("no time left");
  });

  it("caps a configured per-request timeout at the page budget", async () => {
    vi.useFakeTimers();
    vi.stubEnv("API_PAGE_TIMEOUT_MS", "60000");
    vi.stubGlobal("fetch", hangingFetch());

    const pending = fetchUpstreamJson("/x", createUpstreamBudget());
    const outcome = expect(pending).rejects.toThrow("within 7000 ms");
    await vi.advanceTimersByTimeAsync(7000);
    await outcome;
  });

  describe("a busy database (503 with Retry-After)", () => {
    function busy(): Response {
      return new Response(JSON.stringify({ detail: "The database is busy. Retry shortly." }), {
        status: 503,
        headers: { "Retry-After": "5" },
      });
    }

    it("waits as asked and retries once when the budget allows it", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn().mockResolvedValueOnce(busy()).mockResolvedValueOnce(json({ ok: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/summary/stores", createUpstreamBudget(7000));
      await vi.advanceTimersByTimeAsync(4999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toEqual({ ok: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("fails at once, without waiting, when the wait would not fit the budget", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn().mockResolvedValue(busy());
      vi.stubGlobal("fetch", fetchMock);
      const budget = createUpstreamBudget(7000);
      await vi.advanceTimersByTimeAsync(2000);

      await expect(fetchUpstreamJson("/x", budget)).rejects.toThrow("answered 503");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("retries only once", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn().mockImplementation(async () => busy());
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/x", createUpstreamBudget(7000));
      const outcome = expect(pending).rejects.toBeInstanceOf(UpstreamError);
      await vi.advanceTimersByTimeAsync(5000);
      await outcome;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});

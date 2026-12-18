import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";

// A small stand-in for Next's unstable_cache: values are kept per key,
// and a callback that throws stores nothing, as in Next.
const { cacheStore, cacheCalls } = vi.hoisted(() => ({
  cacheStore: new Map<string, unknown>(),
  cacheCalls: [] as Array<{ keys: string[]; options: { tags?: string[]; revalidate?: number } }>,
}));
vi.mock("next/cache", () => ({
  unstable_cache:
    (cb: () => Promise<unknown>, keys: string[], options: { tags?: string[]; revalidate?: number }) =>
    async () => {
      cacheCalls.push({ keys, options });
      const key = JSON.stringify(keys);
      if (cacheStore.has(key)) return cacheStore.get(key);
      const value = await cb();
      cacheStore.set(key, value);
      return value;
    },
}));

import {
  DATA_CACHE_TAG,
  PLATFORM_ABORT_WAIT_MS,
  UpstreamError,
  createUpstreamBudget,
  fetchUpstreamJson,
} from "@/lib/upstream";
import { NotFoundError } from "@/lib/errors";
import { FALLBACK_RETRY_SECONDS, PAGE_UPSTREAM_BUDGET_MS } from "@/lib/api-mode";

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

beforeEach(() => {
  cacheStore.clear();
  cacheCalls.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchUpstreamJson", () => {
  it("calls the API directly and caches the validated body under the shared tag", async () => {
    vi.stubEnv("API_BASE_URL", "http://api.test/");
    const fetchMock = vi.fn().mockResolvedValue(json({ ok: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    const body = await fetchUpstreamJson("/summary/stores", createUpstreamBudget());
    const again = await fetchUpstreamJson("/summary/stores", createUpstreamBudget());

    expect(body).toEqual({ ok: 1 });
    expect(again).toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/summary/stores");
    // The raw response is not cached; the validated result is.
    expect(init.cache).toBeUndefined();
    expect(init.next).toBeUndefined();
    expect(init.headers).toBeUndefined();
    expect(cacheCalls[0].keys).toContain("/summary/stores");
    expect(cacheCalls[0].options.tags).toEqual([DATA_CACHE_TAG]);
  });

  it("never caches a 200 whose body is not JSON", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("<html>", { status: 200 }))
      .mockResolvedValueOnce(json({ ok: 2 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchUpstreamJson("/x", createUpstreamBudget())).rejects.toBeInstanceOf(UpstreamError);
    await expect(fetchUpstreamJson("/x", createUpstreamBudget())).resolves.toEqual({ ok: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never caches a 200 that fails validation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ unexpected: true }))
      .mockResolvedValueOnce(json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const validate = (body: unknown) => {
      if (!Array.isArray((body as { items?: unknown }).items)) throw new UpstreamError("bad shape");
    };

    await expect(fetchUpstreamJson("/x", createUpstreamBudget(), { validate })).rejects.toThrow("bad shape");
    await expect(fetchUpstreamJson("/x", createUpstreamBudget(), { validate })).resolves.toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses an API-fixture answer without caching it and shortens the page lifetime", async () => {
    const fixtureAnswer = { stores: [], freshness: { source: "fixture" } };
    const databaseAnswer = { stores: [], freshness: { source: "database" } };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(fixtureAnswer))
      .mockResolvedValueOnce(json(databaseAnswer));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchUpstreamJson("/summary/stores", createUpstreamBudget())).resolves.toEqual(fixtureAnswer);
    expect(cacheCalls.some((c) => c.options.revalidate === FALLBACK_RETRY_SECONDS)).toBe(true);
    await expect(fetchUpstreamJson("/summary/stores", createUpstreamBudget())).resolves.toEqual(databaseAnswer);
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("{}", { status: 500, headers: { "X-Request-ID": "req-1" } }),
      ),
    );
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
    const outcome = expect(pending).rejects.toThrow(`within ${PAGE_UPSTREAM_BUDGET_MS} ms`);
    await vi.advanceTimersByTimeAsync(PAGE_UPSTREAM_BUDGET_MS);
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

    it.each([
      ["no Retry-After", undefined],
      ["an empty Retry-After", ""],
      ["a date in Retry-After", "Wed, 21 Oct 2026 07:28:00 GMT"],
    ])("does not retry a 503 with %s", async (label, value) => {
      vi.useFakeTimers();
      const headers: Record<string, string> = value === undefined ? {} : { "Retry-After": value };
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("{}", { status: 503, headers }))
        .mockResolvedValueOnce(json({ ok: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson(`/no-retry-after/${label}`, createUpstreamBudget(7000));
      const outcome = expect(pending).rejects.toThrow("answered 503");
      await vi.advanceTimersByTimeAsync(100);
      await outcome;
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

  describe("a 500 that Cloud Run sent itself (no X-Request-ID)", () => {
    /**
     * A stand-in for Cloud Run's own error page. The portal does not
     * match its wording; it only checks that the header is missing and
     * that the body is not uvicorn's.
     */
    function platformAbort(): Response {
      return new Response("<html><body>Error: Server Error</body></html>", {
        status: 500,
        headers: { "Content-Type": "text/html" },
      });
    }

    it("waits a second and retries once when the budget allows it", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn().mockResolvedValueOnce(platformAbort()).mockResolvedValueOnce(json({ ok: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/summary/dashboard", createUpstreamBudget(7000));
      await vi.advanceTimersByTimeAsync(PLATFORM_ABORT_WAIT_MS - 1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toEqual({ ok: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("retries only once", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn().mockImplementation(async () => platformAbort());
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/x", createUpstreamBudget(7000));
      const outcome = expect(pending).rejects.toThrow("without X-Request-ID");
      await vi.advanceTimersByTimeAsync(PLATFORM_ABORT_WAIT_MS);
      await outcome;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("fails at once, without waiting, when the retry would not fit the budget", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn().mockResolvedValue(platformAbort());
      vi.stubGlobal("fetch", fetchMock);
      const budget = createUpstreamBudget(7000);
      await vi.advanceTimersByTimeAsync(5500);

      await expect(fetchUpstreamJson("/x", budget)).rejects.toBeInstanceOf(UpstreamError);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("does not retry a 500 that carries X-Request-ID, which the API itself sent", async () => {
      vi.useFakeTimers();
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ detail: "Internal server error" }), {
            status: 500,
            headers: { "X-Request-ID": "3f2a9c1e", "Content-Type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(json({ ok: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/with-request-id", createUpstreamBudget(7000));
      const outcome = expect(pending).rejects.toThrow("answered 500 for /with-request-id");
      await vi.advanceTimersByTimeAsync(PLATFORM_ABORT_WAIT_MS * 2);
      await outcome;
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("does not retry uvicorn's plain Internal Server Error, which the API process sent", async () => {
      vi.useFakeTimers();
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response("Internal Server Error", {
            status: 500,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
        )
        .mockResolvedValueOnce(json({ ok: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/uvicorn-500", createUpstreamBudget(7000));
      const outcome = expect(pending).rejects.toThrow("answered 500 for /uvicorn-500");
      await vi.advanceTimersByTimeAsync(PLATFORM_ABORT_WAIT_MS * 2);
      await outcome;
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("does not retry other error statuses without X-Request-ID", async () => {
      vi.useFakeTimers();
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
        .mockResolvedValueOnce(json({ ok: 2 }));
      vi.stubGlobal("fetch", fetchMock);

      const pending = fetchUpstreamJson("/bad-gateway", createUpstreamBudget(7000));
      const outcome = expect(pending).rejects.toThrow("answered 502");
      await vi.advanceTimersByTimeAsync(PLATFORM_ABORT_WAIT_MS * 2);
      await outcome;
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe("concurrent requests for one path", () => {
  it("share one API call while it is in flight, and not after", async () => {
    let release: (r: Response) => void = () => {};
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => (release = resolve)));
    vi.stubGlobal("fetch", fetchMock);

    const a = fetchUpstreamJson("/summary/stores", createUpstreamBudget());
    const b = fetchUpstreamJson("/summary/stores", createUpstreamBudget());
    await Promise.resolve();
    release(json({ ok: 1 }));
    expect(await a).toEqual({ ok: 1 });
    expect(await b).toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Each caller still went through the cache, which is what tags its page.
    expect(cacheCalls.filter((c) => c.keys.includes("/summary/stores"))).toHaveLength(2);

    cacheStore.clear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ ok: 2 })));
    expect(await fetchUpstreamJson("/summary/stores", createUpstreamBudget())).toEqual({ ok: 2 });
  });
});

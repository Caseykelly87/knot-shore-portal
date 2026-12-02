import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

const { revalidateTag, logged } = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  logged: [] as unknown[],
}));
vi.mock("next/cache", () => ({ revalidateTag }));
vi.mock("@/lib/logger", () => {
  const record = (...args: unknown[]) => {
    logged.push(args);
  };
  const log = { info: record, warn: record, error: record, debug: record };
  return { logger: log, getRequestLogger: () => log };
});

import { POST } from "@/app/api/revalidate/route";
import { DATA_CACHE_TAG } from "@/lib/upstream";

const SECRET = "s3cret-value-for-tests-only";

function request(auth?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (auth !== undefined) headers.authorization = auth;
  return new NextRequest("http://portal.test/api/revalidate", { method: "POST", headers });
}

function freshness(source: "database" | "fixture") {
  return {
    source,
    reason: source === "database" ? null : "unreachable",
    data_through: "2026-12-01",
    last_run: null,
    stale: false,
    as_of: "2026-12-02T15:00:00+00:00",
  };
}

async function textOf(res: Response): Promise<string> {
  return await res.clone().text();
}

beforeEach(() => {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", "http://api.test");
  vi.stubEnv("REVALIDATE_SECRET", SECRET);
  revalidateTag.mockReset();
  logged.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/revalidate", () => {
  it("is disabled with a 503 when no secret is configured", async () => {
    vi.stubEnv("REVALIDATE_SECRET", "");
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(503);
    expect((await res.json()).detail).toMatch(/REVALIDATE_SECRET/);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ["no header", undefined],
    ["a wrong secret", "Bearer not-the-secret"],
    ["the secret without the Bearer scheme", SECRET],
    ["a longer value that starts with the secret", `Bearer ${SECRET}x`],
    ["an empty bearer", "Bearer "],
  ])("answers 401 to %s", async (_name, auth) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(request(auth));
    expect(res.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("revalidates the data tag when the API is serving its database", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(freshness("database"))));
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(request(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      revalidated: true,
      tag: DATA_CACHE_TAG,
      data_through: "2026-12-01",
    });
    expect(revalidateTag).toHaveBeenCalledWith(DATA_CACHE_TAG);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/freshness");
    expect(init.cache).toBe("no-store");
  });

  it("keeps the cached pages when the API cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ revalidated: false, reason: "upstream_unavailable" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("keeps the cached pages when the API answers with an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(502);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("keeps the cached pages when the API has fallen back to its fixtures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(freshness("fixture")))));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ revalidated: false, reason: "upstream_serving_fixtures" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("waits while a pipeline run is still in progress", async () => {
    // Pages rendered now would cache a half-loaded day until the next call.
    const running = {
      ...freshness("database"),
      last_run: { run_id: 9, status: "running", started_at: "2026-12-02T11:00:00+00:00", finished_at: null },
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(running))));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ revalidated: false, reason: "run_in_progress" });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("revalidates without asking the API in offline mode", async () => {
    vi.stubEnv("API_MODE", "offline");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(revalidateTag).toHaveBeenCalledWith(DATA_CACHE_TAG);
  });

  it("never puts the secret in a response or a log line", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(freshness("database")))));
    const bodies = [
      await textOf(await POST(request(`Bearer ${SECRET}`))),
      await textOf(await POST(request(`Bearer ${SECRET}-wrong`))),
      await textOf(await POST(request(undefined))),
    ];
    for (const body of bodies) expect(body).not.toContain(SECRET);
    expect(logged.length).toBeGreaterThan(0);
    expect(JSON.stringify(logged)).not.toContain(SECRET);
  });
});

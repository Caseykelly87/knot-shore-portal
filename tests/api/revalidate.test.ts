import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

const { revalidateTag, logged } = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  logged: [] as unknown[],
}));
vi.mock("next/cache", () => ({ revalidateTag }));
const { events } = vi.hoisted(() => ({ events: [] as string[] }));
vi.mock("next/dist/client/components/static-generation-async-storage.external", () => ({
  staticGenerationAsyncStorage: {
    getStore: () => ({
      incrementalCache: {
        revalidateTag: async (tags: string[]) => {
          events.push(`clear ${tags.join(",")}`);
        },
      },
    }),
  },
}));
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

const PAGES = ["/", "/stores", "/departments", "/exceptions", "/about/detection-quality"];

function pageHtml(source: string, through: string): string {
  return `<html><body><div data-testid="data-freshness" data-source="${source}" data-through="${through}" data-stale="false"></div></body></html>`;
}

/**
 * The API answers /freshness; the portal itself (http://portal.test)
 * answers the warmed pages. `pages` overrides one page's answer.
 */
function apiAndPortal(
  source: "database" | "fixture" = "database",
  pages: Record<string, Response | Error> = {},
) {
  return vi.fn(async (input: string) => {
    const url = new URL(input);
    if (url.origin === "http://api.test") {
      return new Response(JSON.stringify(freshness(source)));
    }
    const override = pages[url.pathname];
    if (override instanceof Error) throw override;
    if (override) return override;
    return new Response(pageHtml("database", "2026-12-01"), { status: 200 });
  });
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
  events.length = 0;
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
    expect(events.filter((e) => e.startsWith("clear"))).toEqual([]);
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
    expect(events.filter((e) => e.startsWith("clear"))).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("revalidates, renders every prerendered data page and reports each one", async () => {
    const fetchMock = apiAndPortal();
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(request(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      revalidated: true,
      tag: DATA_CACHE_TAG,
      data_through: "2026-12-01",
      pages: PAGES.map((path) => ({ path, status: 200, source: "database", data_through: "2026-12-01" })),
    });
    expect(events).toContain(`clear ${DATA_CACHE_TAG}`);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api.test/freshness");
    expect(init.cache).toBe("no-store");
    // The pages are rendered after the tag is cleared, at the request's own origin.
    expect(fetchMock.mock.calls.slice(1).map((c) => c[0]).sort()).toEqual(
      PAGES.map((p) => `http://portal.test${p}`).sort(),
    );
  });

  it("clears the tag in the cache before it renders the pages", async () => {
    // revalidateTag alone takes effect only after the handler returns, so
    // pages rendered inside it would be the old cached ones.
    const portal = apiAndPortal();
    vi.stubGlobal("fetch", async (input: string) => {
      events.push(`fetch ${new URL(input).pathname}`);
      return portal(input);
    });

    await POST(request(`Bearer ${SECRET}`));

    // Not through revalidateTag, which Next would apply again after the
    // response and so discard the pages just rendered.
    expect(revalidateTag).not.toHaveBeenCalled();
    const clear = events.indexOf(`clear ${DATA_CACHE_TAG}`);
    expect(clear).toBeGreaterThan(events.indexOf("fetch /freshness"));
    expect(events.slice(clear + 1)).toHaveLength(5);
    expect(events.slice(clear + 1).every((e) => e.startsWith("fetch /") && e !== "fetch /freshness")).toBe(true);
  });

  it("renders the pages at PORTAL_URL when it is set", async () => {
    vi.stubEnv("PORTAL_URL", "https://portal.example/");
    const fetchMock = vi.fn(async (input: string) =>
      input.startsWith("http://api.test")
        ? new Response(JSON.stringify(freshness("database")))
        : new Response(pageHtml("database", "2026-12-01")),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(request(`Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    const pageCalls = fetchMock.mock.calls.slice(1).map((c) => String(c[0]));
    expect(pageCalls).toHaveLength(PAGES.length);
    expect(pageCalls.every((u) => u.startsWith("https://portal.example/"))).toBe(true);
  });

  it.each([
    ["a page built from the portal fixtures", "/stores", new Response(pageHtml("portal-fixture", "2025-12-31"))],
    ["a page built from the API's fixtures", "/", new Response(pageHtml("api-fixture", "2025-12-31"))],
    ["a page with older data than the API reports", "/departments", new Response(pageHtml("database", "2026-11-30"))],
    ["a page that answers with an error", "/exceptions", new Response("oops", { status: 500 })],
    ["a page that cannot be reached", "/about/detection-quality", new TypeError("fetch failed")],
  ])("answers 502 naming the page when %s", async (_name, path, answer) => {
    vi.stubGlobal("fetch", apiAndPortal("database", { [path]: answer }));

    const res = await POST(request(`Bearer ${SECRET}`));
    const body = await res.json();

    expect(res.status).toBe(502);
    expect(body).toMatchObject({ revalidated: true, reason: "pages_not_from_database", data_through: "2026-12-01" });
    expect(body.pages).toHaveLength(PAGES.length);
    const failed = body.pages.filter(
      (p: { source: string; data_through: string; status: number }) =>
        p.status !== 200 || p.source !== "database" || p.data_through !== "2026-12-01",
    );
    expect(failed.map((p: { path: string }) => p.path)).toEqual([path]);
  });

  it("keeps the cached pages when the API cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ revalidated: false, reason: "upstream_unavailable" });
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(events.filter((e) => e.startsWith("clear"))).toEqual([]);
  });

  it("keeps the cached pages when the API answers with an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(502);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(events.filter((e) => e.startsWith("clear"))).toEqual([]);
  });

  it("keeps the cached pages when the API has fallen back to its fixtures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(freshness("fixture")))));
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ revalidated: false, reason: "upstream_serving_fixtures" });
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(events.filter((e) => e.startsWith("clear"))).toEqual([]);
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
    expect(events.filter((e) => e.startsWith("clear"))).toEqual([]);
  });

  it("revalidates without asking the API in offline mode", async () => {
    vi.stubEnv("API_MODE", "offline");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(request(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(events).toContain(`clear ${DATA_CACHE_TAG}`);
  });

  it("never puts the secret in a response or a log line", async () => {
    vi.stubGlobal("fetch", apiAndPortal());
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

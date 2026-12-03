import { describe, it, expect, afterEach, vi } from "vitest";

const { unstableCache } = vi.hoisted(() => ({ unstableCache: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (cb: () => Promise<unknown>, keys: string[], options: unknown) => {
    unstableCache(keys, options);
    return cb;
  },
}));

import { loadPageData } from "@/lib/page-data";
import { NotFoundError } from "@/lib/errors";
import { UpstreamError } from "@/lib/upstream";
import { FALLBACK_RETRY_SECONDS } from "@/lib/api-mode";
import type { PageFreshness } from "@/lib/data-source-state";
import "../support/warm-fixtures";

afterEach(() => {
  vi.unstubAllEnvs();
  unstableCache.mockReset();
});

const offline = vi.fn(async (freshness: PageFreshness) => ({ from: "fixtures", freshness }));

describe("loadPageData", () => {
  it("uses the fixtures in offline mode without touching the upstream", async () => {
    vi.stubEnv("API_MODE", "offline");
    const online = vi.fn();
    const data = await loadPageData("p", { online, offline });
    expect(online).not.toHaveBeenCalled();
    expect(data.freshness).toEqual({
      source: "portal-fixture",
      dataThrough: "2025-12-31",
      stale: false,
      portalReason: "offline",
    });
    expect(unstableCache).not.toHaveBeenCalled();
  });

  it("uses the upstream in online mode", async () => {
    vi.stubEnv("API_MODE", "online");
    const data = await loadPageData("p", { online: async () => ({ from: "api" }), offline });
    expect(data).toEqual({ from: "api" });
    expect(unstableCache).not.toHaveBeenCalled();
  });

  it("falls back to the fixtures, says why, and shortens the page lifetime when the upstream fails", async () => {
    vi.stubEnv("API_MODE", "online");
    const data = await loadPageData("p", {
      online: async () => {
        throw new UpstreamError("down");
      },
      offline,
    });
    expect(data).toMatchObject({
      from: "fixtures",
      freshness: { source: "portal-fixture", portalReason: "upstream_failed", dataThrough: "2025-12-31" },
    });
    expect(unstableCache).toHaveBeenCalledWith(["portal-fixture-fallback"], {
      revalidate: FALLBACK_RETRY_SECONDS,
    });
  });

  it("passes a not-found answer through instead of falling back", async () => {
    vi.stubEnv("API_MODE", "online");
    await expect(
      loadPageData("p", {
        online: async () => {
          throw new NotFoundError("no such store");
        },
        offline,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(unstableCache).not.toHaveBeenCalled();
  });
});

import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

import { GET as healthGET } from "@/app/api/health/route";

/**
 * /api/health is public on the Vercel deployment. Two rules hold in
 * every mode: the body never carries a filesystem path from the machine
 * that built or serves it, and the status describes what the portal
 * itself depends on. In offline mode that is only the bundled fixtures,
 * so the portal is healthy and the macro pipeline is not part of the
 * picture.
 */

const PATH_LIKE = /^[A-Za-z]:[\\/]|\\|^\/(?:[^/\s]+\/)+/;

function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => collectStrings(v, out));
  }
  return out;
}

function collectKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => collectKeys(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      collectKeys(v, out);
    }
  }
  return out;
}

describe("/api/health", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe("offline mode", () => {
    it("reports the portal healthy because the bundled fixtures are all it needs", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.status).toBe("healthy");
      expect(body.grocery_pipeline.status).toBe("healthy");
      expect(body.grocery_pipeline.mode).toBe("offline");
    });

    it("does not report the macro pipeline as a failure, since the portal never reads it", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(body.macro_pipeline.status).not.toBe("unavailable");
      expect(JSON.stringify(body)).not.toMatch(/unreachable|degraded/);
    });

    it("never exposes a filesystem path", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(collectKeys(body).filter((k) => k.endsWith("_path"))).toEqual([]);
      expect(collectStrings(body).filter((s) => PATH_LIKE.test(s))).toEqual([]);
    });
  });

  describe("online mode", () => {
    it("passes the upstream status through but drops path fields", async () => {
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test");
      const upstreamBody = {
        status: "degraded",
        version: "1.0.0",
        grocery_pipeline: {
          status: "healthy",
          mode: "online",
          canonical_path: "/srv/data/canonical",
        },
        macro_pipeline: { status: "unavailable", reason: "database unreachable" },
      };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify(upstreamBody), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ),
      );

      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.status).toBe("degraded");
      expect(body.grocery_pipeline).toEqual({ status: "healthy", mode: "online" });
      expect(body.macro_pipeline).toEqual(upstreamBody.macro_pipeline);
      expect(collectStrings(body).filter((s) => PATH_LIKE.test(s))).toEqual([]);
    });
  });
});

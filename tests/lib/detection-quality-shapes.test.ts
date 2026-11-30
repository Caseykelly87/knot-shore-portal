import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/get-base-url", () => ({
  getBaseUrl: vi.fn(() => "http://portal.test"),
}));

import { GET } from "@/app/api/insights/detection-quality/route";
import { fetchDetectionQuality } from "@/lib/detection-quality-data";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import type { DetectionQuality } from "@/lib/types";

// The report can arrive with or without the holdout block and the
// scope's window and training seed. Both shapes must pass through the
// route and the fetcher unchanged, and the types must accept both.
const withHoldout: DetectionQuality = loadDetectionQualityFixture();

function stripped(extra: "absent" | "null"): DetectionQuality {
  const { holdout: _holdout, ...rest } = structuredClone(withHoldout);
  void _holdout;
  const scope = { ...rest.scope };
  if (extra === "absent") {
    delete scope.window;
    delete scope.training_seed;
    return { ...rest, scope };
  }
  return { ...rest, holdout: null, scope: { ...scope, window: null, training_seed: null } };
}

const SHAPES: Array<[string, DetectionQuality]> = [
  ["with holdout, window and training seed", withHoldout],
  ["with the holdout, window and training seed absent", stripped("absent")],
  ["with the holdout, window and training seed null", stripped("null")],
];

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

describe("detection-quality report shapes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("the bundled fixture carries the holdout block and the scope fields", () => {
    expect(withHoldout.holdout?.seed).toBe(43);
    expect(withHoldout.holdout?.thresholds_refit).toBe(false);
    expect(withHoldout.scope.training_seed).toBe(42);
    expect(withHoldout.scope.window).toEqual({ start: "2024-01-01", end: "2025-12-31" });
  });

  describe.each(SHAPES)("%s", (_name, body) => {
    it("is proxied through the route unchanged", async () => {
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test");
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(body)));

      const res = await GET(new NextRequest("http://localhost/api/insights/detection-quality"));

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(JSON.parse(JSON.stringify(body)));
    });

    it("is returned by the online fetcher unchanged", async () => {
      vi.stubEnv("API_MODE", "online");
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(body)));

      const data = await fetchDetectionQuality();

      expect(data).toEqual(JSON.parse(JSON.stringify(body)));
      expect(data.contract.passes).toBe(body.contract.passes);
    });
  });
});

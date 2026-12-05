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
      expect(body.grocery_pipeline.mode).toBe("fixture");
    });

    it("lists the five grocery data sets, each read from the bundled fixtures", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(Object.keys(body.grocery_pipeline.datasets).sort()).toEqual([
        "anomaly_flags",
        "department_daily_metrics",
        "detection_quality",
        "dim_stores",
        "store_daily_metrics",
      ]);
      for (const dataset of Object.values(body.grocery_pipeline.datasets)) {
        expect(dataset).toMatchObject({ source: "fixture", readable: true });
      }
      expect(body.grocery_pipeline.data_through).toBe("2025-12-31");
      expect(body.grocery_pipeline.reason).toBe("not_configured");
    });

    it("says the summaries come from bundled files, with no marts to report", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(body.grocery_pipeline.served_from).toBe("fixture");
      expect(body.grocery_pipeline.marts).toBeNull();
    });

    it("has no run history and no on-target verdict, as the API's own files mode has none", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(body.grocery_pipeline.recent_runs).toEqual([]);
      expect(body.grocery_pipeline.on_target).toBeNull();
      // The frozen demo's target is the end of its window, which is also its data_through.
      expect(body.grocery_pipeline.target_data_through).toBe(body.grocery_pipeline.data_through);
    });

    it("does not report the macro pipeline as a failure, since the portal never reads it", async () => {
      vi.stubEnv("API_MODE", "offline");
      const res = await healthGET(new NextRequest("http://localhost/api/health"));
      const body = await res.json();

      expect(body.macro_pipeline.status).toBe("not_configured");
      expect(body.macro_pipeline.reason).toMatch(/does not read macro data/);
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
    function stubUpstream(body: unknown, status = 200) {
      vi.stubEnv("API_MODE", "online");
      vi.stubEnv("API_BASE_URL", "http://upstream.test");
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
          }),
        ),
      );
    }

    const mixedUpstream = {
      status: "degraded",
      version: "1.0.0",
      grocery_pipeline: {
        status: "healthy",
        mode: "mixed",
        reason: "not_configured",
        data_through: "2025-12-31",
        last_run: null,
        stale: false,
        datasets: {
          store_daily_metrics: { source: "live", readable: true, data_through: "2025-12-31" },
          department_daily_metrics: { source: "live", readable: true, data_through: "2025-12-31" },
          anomaly_flags: { source: "live", readable: true, data_through: "2025-12-31" },
          dim_stores: { source: "live", readable: true, data_through: null },
          detection_quality: { source: "fixture", readable: true, data_through: null },
        },
      },
      macro_pipeline: { status: "unavailable", reason: "database unreachable" },
    };

    it("relays the upstream health unchanged, mode and per-file sources included", async () => {
      stubUpstream(mixedUpstream);
      const res = await healthGET(new NextRequest("http://localhost/api/health"));

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(mixedUpstream);
    });

    it("relays which part of the API serves the summaries, and each mart's state", async () => {
      const marts = {
        dashboard_summary: { readable: true, current: true, data_through: "2026-12-02" },
        store_day: { readable: true, current: false, data_through: "2026-12-01" },
      };
      stubUpstream({
        ...mixedUpstream,
        grocery_pipeline: { ...mixedUpstream.grocery_pipeline, served_from: "landing", marts },
      });
      const body = await (await healthGET(new NextRequest("http://localhost/api/health"))).json();

      expect(body.grocery_pipeline.served_from).toBe("landing");
      expect(body.grocery_pipeline.marts).toEqual(marts);
    });

    it("relays the run history, the on-target verdict and the target date unchanged", async () => {
      const history = {
        recent_runs: [
          {
            run_id: 41,
            status: "succeeded",
            macro_status: "skipped",
            trigger: "cloud-scheduler",
            started_at: "2026-12-04T10:07:02Z",
            finished_at: "2026-12-04T10:09:40Z",
            duration_seconds: 158,
            rows_store: 8,
            rows_department: 80,
            rows_flags: 1,
          },
          {
            run_id: 40,
            status: "failed",
            macro_status: null,
            trigger: null,
            started_at: "2026-12-03T10:07:11Z",
            finished_at: null,
            duration_seconds: null,
            rows_store: null,
            rows_department: null,
            rows_flags: null,
          },
        ],
        on_target: true,
        target_data_through: "2026-12-03",
      };
      stubUpstream({
        ...mixedUpstream,
        grocery_pipeline: { ...mixedUpstream.grocery_pipeline, ...history },
      });
      const body = await (await healthGET(new NextRequest("http://localhost/api/health"))).json();

      expect(body.grocery_pipeline).toMatchObject(history);
      expect(body.grocery_pipeline.on_target).toBe(true);
    });

    it("keeps the upstream 503 when a grocery file cannot be read", async () => {
      const unhealthy = {
        ...mixedUpstream,
        status: "unhealthy",
        grocery_pipeline: {
          ...mixedUpstream.grocery_pipeline,
          status: "unavailable",
          datasets: {
            ...mixedUpstream.grocery_pipeline.datasets,
            anomaly_flags: { source: "live", readable: false, data_through: null },
          },
        },
      };
      stubUpstream(unhealthy, 503);
      const res = await healthGET(new NextRequest("http://localhost/api/health"));

      expect(res.status).toBe(503);
      expect((await res.json()).grocery_pipeline.datasets.anomaly_flags.readable).toBe(false);
    });

    it("still drops any path field an older API version might send", async () => {
      stubUpstream({
        ...mixedUpstream,
        grocery_pipeline: { ...mixedUpstream.grocery_pipeline, canonical_path: "/srv/data" },
      });
      const body = await (await healthGET(new NextRequest("http://localhost/api/health"))).json();

      expect(collectKeys(body).filter((k) => k.endsWith("_path"))).toEqual([]);
      expect(collectStrings(body).filter((s) => PATH_LIKE.test(s))).toEqual([]);
    });
  });
});

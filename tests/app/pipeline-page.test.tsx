import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import PipelinePage from "@/app/pipeline/page";
import * as pipelinePage from "@/app/pipeline/page";
import { PIPELINE_PAGE_SECONDS } from "@/lib/pipeline-health-data";
import { API_BASE, stubApi } from "../support/summary-samples";
import { sampleHealth } from "../support/pipeline-samples";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function online(routes: Record<string, unknown>) {
  vi.stubEnv("API_MODE", "online");
  vi.stubEnv("API_BASE_URL", API_BASE);
  const api = stubApi(routes);
  vi.stubGlobal("fetch", api.fetchMock);
  return api;
}

describe("the pipeline page", () => {
  it("is rendered again at most every five minutes", () => {
    expect(pipelinePage.revalidate).toBe(PIPELINE_PAGE_SECONDS);
  });

  it("shows the checks, the runs, the marts and the row counts from the API", async () => {
    const api = online({ "/health/pipeline": sampleHealth() });
    render(await PipelinePage());
    expect(api.calls.map((c) => new URL(c.url).pathname)).toEqual(["/health/pipeline"]);

    const checks = screen.getAllByTestId("pipeline-check");
    expect(checks.map((c) => c.getAttribute("data-tone"))).toEqual(["ok", "ok", "ok", "ok"]);

    const runs = within(screen.getByTestId("runs-table")).getAllByRole("row");
    expect(runs).toHaveLength(3);
    expect(runs[1]).toHaveTextContent("48");
    expect(runs[1]).toHaveTextContent("Backup schedule");
    expect(runs[1]).toHaveTextContent("None new");
    expect(runs[2]).toHaveTextContent("Dec 17, 2026");
    expect(runs[2]).toHaveTextContent("26 / 260 / 1");

    const marts = within(screen.getByTestId("marts-table")).getAllByRole("row");
    expect(marts).toHaveLength(6);
    expect(marts[5]).toHaveTextContent("dim_store");
    expect(marts[5]).toHaveTextContent("Not recorded");

    const tables = screen.getByTestId("tables-table");
    expect(tables).toHaveTextContent("247,902");
    expect(tables).toHaveTextContent("Cannot be read");

    expect(screen.getByTestId("dbt-tests-note")).toHaveTextContent(/not stored where the API can read them/);
    expect(screen.getByTestId("pipeline-read-at")).toHaveTextContent("Read Dec 18, 10:00 AM CST");
  }, 20_000);

  it("says the state is unknown, never healthy, when the API does not answer", async () => {
    vi.stubEnv("API_MODE", "online");
    vi.stubEnv("API_BASE_URL", API_BASE);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    render(await PipelinePage());
    expect(screen.getByTestId("pipeline-unavailable")).toHaveTextContent(
      "the pipeline's state is unknown here, not healthy or failed",
    );
    expect(screen.getByTestId("pipeline-unavailable")).toHaveTextContent("after 5 minutes");
    expect(screen.queryByTestId("pipeline-check")).toBeNull();
    expect(screen.queryByTestId("runs-table")).toBeNull();
  }, 20_000);

  it("treats an answer of the wrong shape as no answer", async () => {
    online({ "/health/pipeline": { status: "healthy" } });
    render(await PipelinePage());
    expect(screen.getByTestId("pipeline-unavailable")).toBeInTheDocument();
  }, 20_000);

  it("shows no run log when the API serves its bundled files", async () => {
    online({
      "/health/pipeline": sampleHealth({ source: "fixture", reason: "unreachable", runs: [], run_totals: null, marts: null, tables: null, on_target: null }),
    });
    render(await PipelinePage());
    const [check] = screen.getAllByTestId("pipeline-check");
    expect(check).toHaveTextContent("serving its bundled files");
    expect(screen.queryByTestId("runs-table")).toBeNull();
    expect(screen.queryByTestId("marts-table")).toBeNull();
  }, 20_000);

  it("reads nothing in demo mode and says why", async () => {
    vi.stubEnv("API_MODE", "offline");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(await PipelinePage());
    expect(screen.getByTestId("pipeline-demo")).toHaveTextContent(/demo mode has no API/);
    expect(fetchMock).not.toHaveBeenCalled();
  }, 20_000);
});

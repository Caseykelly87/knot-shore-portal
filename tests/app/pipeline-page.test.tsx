import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import PipelinePage from "@/app/pipeline/page";
import * as pipelinePage from "@/app/pipeline/page";
import { PIPELINE_PAGE_SECONDS } from "@/lib/pipeline-health-data";
import { API_BASE, stubApi } from "../support/summary-samples";
import { BLANK_MARK } from "@/lib/formatters";
import { sampleBuild, sampleHealth, sampleRun } from "../support/pipeline-samples";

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
    expect(checks.map((c) => c.getAttribute("data-tone"))).toEqual(["ok", "ok", "ok", "ok", "ok"]);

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
    expect(marts[5]).toHaveTextContent("Rebuilt on every build");

    const tables = screen.getByTestId("tables-table");
    expect(tables).toHaveTextContent("247,902");
    expect(tables).toHaveTextContent("Cannot be read");

    const builds = within(screen.getByTestId("dbt-builds-table")).getAllByRole("row");
    expect(builds).toHaveLength(3);
    expect(builds[1]).toHaveTextContent("Dec 18, 4:08 AM CST");
    expect(builds[1]).toHaveTextContent("79 passed");
    expect(builds[1]).toHaveTextContent("14 built");
    expect(screen.getByTestId("dbt-problems-none")).toHaveTextContent("Every test of the latest build passed.");
    expect(screen.queryByTestId("dbt-tests-note")).toBeNull();
    expect(screen.getByTestId("pipeline-read-at")).toHaveTextContent("Read Dec 18, 10:00 AM CST");
  }, 20_000);

  it("marks a missing value the way the rest of the portal does, with no dash", async () => {
    const health = sampleHealth();
    online({
      "/health/pipeline": sampleHealth({
        runs: [sampleRun({ macro_status: null, rows_store: null, rows_department: null, rows_flags: null })],
        marts: [
          { name: "store_summary", readable: true, current: false, data_through: null, source_load_id: null, built_at: null },
        ],
        dbt_builds: [sampleBuild({ load_id: null })],
        tables: health.tables,
      }),
    });
    const { container } = render(await PipelinePage());

    const run = within(screen.getByTestId("runs-table")).getAllByRole("row")[1];
    const runCells = within(run).getAllByRole("cell").map((cell) => cell.textContent);
    expect(runCells[5]).toBe(BLANK_MARK);
    expect(runCells[7]).toBe(BLANK_MARK);

    const mart = within(screen.getByTestId("marts-table")).getAllByRole("row")[1];
    const martCells = within(mart).getAllByRole("cell").map((cell) => cell.textContent);
    expect(martCells.slice(2)).toEqual([BLANK_MARK, BLANK_MARK, "Rebuilt on every build"]);

    const build = within(screen.getByTestId("dbt-builds-table")).getAllByRole("row")[1];
    expect(within(build).getAllByRole("cell")[2]).toHaveTextContent(BLANK_MARK);

    expect(container.textContent).not.toMatch(/[\u2013\u2014]/);
    expect(container.textContent).not.toContain("Not recorded");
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
    expect(screen.queryByTestId("dbt-builds-table")).toBeNull();
    expect(screen.queryByTestId("dbt-tests-note")).toBeNull();
  }, 20_000);

  it("lists the tests of a failed dbt build", async () => {
    online({
      "/health/pipeline": sampleHealth({
        dbt_builds: [
          sampleBuild({ build_id: 13, status: "failed", tests_pass: 71, tests_fail: 3, tests_skipped: 5, models_ok: 12, models_skipped: 2 }),
          sampleBuild(),
        ],
        dbt_problems: [
          { test_name: "assert_store_sales_match_canonical_totals", model: null, status: "fail", failures: 1 },
          { test_name: "accepted_range_store_day_total_sales", model: "store_day", status: "warn", failures: 4 },
        ],
      }),
    });
    render(await PipelinePage());
    expect(screen.getAllByTestId("pipeline-check")[4]).toHaveAttribute("data-tone", "bad");
    const builds = within(screen.getByTestId("dbt-builds-table")).getAllByRole("row");
    expect(builds[1]).toHaveTextContent("failed");
    expect(builds[1]).toHaveTextContent("71 passed, 3 failed, 5 skipped");
    expect(builds[1]).toHaveTextContent("12 built, 2 skipped");
    const problems = within(screen.getByTestId("dbt-problems")).getAllByRole("listitem");
    expect(problems[0]).toHaveTextContent("Failed assert_store_sales_match_canonical_totals (1 row)");
    expect(problems[1]).toHaveTextContent("Warned accepted_range_store_day_total_sales on store_day (4 rows)");
    expect(screen.queryByTestId("dbt-problems-none")).toBeNull();
  }, 20_000);

  it("keeps the note when the API reports no dbt results", async () => {
    online({ "/health/pipeline": { ...sampleHealth(), dbt_builds: undefined, dbt_problems: undefined } });
    render(await PipelinePage());
    expect(screen.getAllByTestId("pipeline-check")[4]).toHaveAttribute("data-tone", "info");
    expect(screen.getByTestId("dbt-tests-note")).toHaveTextContent(/does not report dbt test results from this database yet/);
    expect(screen.queryByTestId("dbt-builds-table")).toBeNull();
  }, 20_000);

  it("says when no dbt build has been recorded", async () => {
    online({ "/health/pipeline": sampleHealth({ dbt_builds: [], dbt_problems: [] }) });
    render(await PipelinePage());
    expect(screen.getByTestId("dbt-builds-empty")).toHaveTextContent("No dbt build has been recorded yet.");
    expect(screen.queryByTestId("dbt-problems-none")).toBeNull();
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

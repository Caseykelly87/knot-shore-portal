import { describe, it, expect } from "vitest";
import {
  datesLoaded,
  formatChicagoTime,
  formatDuration,
  pipelineChecks,
  rowsWritten,
  triggerLabel,
} from "@/lib/pipeline-health";
import { sampleHealth, sampleRun } from "../support/pipeline-samples";

function tones(health = sampleHealth()) {
  return Object.fromEntries(pipelineChecks(health).map((c) => [c.label, c.tone]));
}

describe("the pipeline checks", () => {
  it("are all OK for a healthy answer", () => {
    expect(tones()).toEqual({
      "Data freshness": "ok",
      "Latest run": "ok",
      Failures: "ok",
      "dbt marts": "ok",
    });
    const text = pipelineChecks(sampleHealth()).map((c) => c.text).join(" ");
    expect(text).toContain("The data reaches Dec 17, 2026, the date it should reach now.");
    expect(text).toContain("0 failed runs of 23 runs recorded");
  });

  it("flag data behind the target, as a problem once it is stale", () => {
    const behind = sampleHealth({ on_target: false, target_data_through: "2026-12-18" });
    expect(tones(behind)["Data freshness"]).toBe("warn");
    expect(pipelineChecks(behind)[0].text).toBe("The data reaches Dec 17, 2026; it should reach Dec 18, 2026 by now.");
    expect(tones({ ...behind, stale: true })["Data freshness"]).toBe("bad");
    expect(tones(sampleHealth({ data_through: null, on_target: false }))["Data freshness"]).toBe("bad");
  });

  it("report a failed or running latest run", () => {
    expect(tones(sampleHealth({ runs: [sampleRun({ status: "failed" })] }))["Latest run"]).toBe("bad");
    const running = sampleHealth({ runs: [sampleRun({ status: "running", finished_at: null, duration_seconds: null })] });
    expect(tones(running)["Latest run"]).toBe("info");
    expect(tones(sampleHealth({ runs: [] }))["Latest run"]).toBe("warn");
  });

  it("count failures since the last success", () => {
    const base = sampleHealth().run_totals!;
    const failing = sampleHealth({ run_totals: { ...base, failed: 2, failed_since_last_success: 2 } });
    expect(tones(failing).Failures).toBe("bad");
    expect(pipelineChecks(failing)[2].text).toBe("2 runs have failed since the last success.");
    const recovered = sampleHealth({ run_totals: { ...base, failed: 1, failed_since_last_success: 0 } });
    expect(tones(recovered).Failures).toBe("info");
    expect(tones(sampleHealth({ run_totals: null })).Failures).toBe("warn");
  });

  it("name marts that cannot be read and count marts behind the load", () => {
    const marts = sampleHealth().marts!;
    const behind = sampleHealth({ marts: marts.map((m, i) => (i === 0 ? { ...m, current: false } : m)) });
    expect(tones(behind)["dbt marts"]).toBe("warn");
    expect(pipelineChecks(behind)[3].text).toMatch(/^1 mart is behind the latest load/);
    const unreadable = sampleHealth({ marts: marts.map((m, i) => (i === 1 ? { ...m, readable: false, current: false } : m)) });
    expect(tones(unreadable)["dbt marts"]).toBe("bad");
    expect(pipelineChecks(unreadable)[3].text).toBe("1 mart cannot be read: store_summary.");
  });

  it("say only that there is no run log when the API serves its files", () => {
    const files = sampleHealth({ source: "fixture", reason: "unreachable", runs: [], run_totals: null, marts: null, tables: null, on_target: null });
    expect(pipelineChecks(files)).toEqual([
      expect.objectContaining({ label: "Source", tone: "warn" }),
    ]);
  });
});

describe("a run's wording", () => {
  it("names the dates it loaded, or that it loaded none", () => {
    expect(datesLoaded(sampleRun())).toBe("Dec 17, 2026");
    expect(datesLoaded(sampleRun({ business_date_from: "2026-12-15" }))).toBe("Dec 15, 2026 to Dec 17, 2026");
    const none = { business_date_from: null, business_date_to: null };
    expect(datesLoaded(sampleRun(none))).toBe("None new");
    expect(datesLoaded(sampleRun({ ...none, status: "failed" }))).toBe("None");
    expect(datesLoaded(sampleRun({ ...none, status: "running" }))).toBe("Loading");
  });

  it("lists rows written, store / department / flags", () => {
    expect(rowsWritten(sampleRun())).toBe("26 / 260 / 1");
    expect(rowsWritten(sampleRun({ rows_store: 2500, rows_department: null }))).toBe("2,500 / – / 1");
    expect(rowsWritten(sampleRun({ rows_store: null, rows_department: null, rows_flags: null }))).toBe("–");
  });

  it("says what started it", () => {
    expect(triggerLabel("cloud-scheduler")).toBe("Daily schedule");
    expect(triggerLabel("github-schedule")).toBe("Backup schedule");
    expect(triggerLabel(null)).toBe("Not recorded");
    expect(triggerLabel("something-new")).toBe("something-new");
  });

  it("formats durations and Central times", () => {
    expect(formatDuration(6.719)).toBe("6.7 s");
    expect(formatDuration(72.4)).toBe("1 min 12 s");
    expect(formatDuration(null)).toBe("still running");
    expect(formatChicagoTime("2026-12-18T10:07:47Z")).toBe("Dec 18, 4:07 AM CST");
    expect(formatChicagoTime("2026-07-01T15:00:00Z")).toBe("Jul 1, 10:00 AM CDT");
  });
});

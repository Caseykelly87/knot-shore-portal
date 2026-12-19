import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { PAGE_RECORD_FILE, readPageRecords, recordBuiltPage } from "@/lib/deploy/build-record";

const BUILD = { NEXT_PHASE: "phase-production-build" };

describe("the page record", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = "";
    vi.restoreAllMocks();
  });
  const project = () => (dir = mkdtempSync(join(tmpdir(), "page-record-")));

  it("writes one line per render during next build, and reads them back", () => {
    const cwd = project();
    recordBuiltPage({ path: "/", source: "database", through: "2026-12-17" }, BUILD, cwd);
    recordBuiltPage({ path: "/stores/1", source: "portal-fixture", through: "2025-12-31" }, BUILD, cwd);
    expect(readFileSync(join(cwd, PAGE_RECORD_FILE), "utf8").trim().split("\n")).toHaveLength(2);
    expect(readPageRecords(cwd)).toEqual([
      { path: "/", source: "database", through: "2026-12-17" },
      { path: "/stores/1", source: "portal-fixture", through: "2025-12-31" },
    ]);
  });

  it.each([undefined, "phase-production-server", "phase-development-server"])(
    "writes nothing outside next build (NEXT_PHASE %s)",
    (phase) => {
      const cwd = project();
      recordBuiltPage({ path: "/", source: "database", through: "2026-12-17" }, { NEXT_PHASE: phase }, cwd);
      expect(readPageRecords(cwd)).toEqual([]);
    },
  );

  it("reads no records when the build wrote none", () => {
    expect(readPageRecords(project())).toEqual([]);
  });

  it("skips lines that are not records", () => {
    const cwd = project();
    mkdirSync(join(cwd, ".next"));
    writeFileSync(
      join(cwd, PAGE_RECORD_FILE),
      ['{"path":"/","source":"database","through":"2026-12-17"}', "not json", '{"path":"/x"}', '{"path":"/y","source":"database"}', ""].join("\n"),
    );
    expect(readPageRecords(cwd)).toEqual([
      { path: "/", source: "database", through: "2026-12-17" },
      { path: "/y", source: "database", through: "" },
    ]);
  });

  it("logs a failed write and does not throw", () => {
    const cwd = project();
    // A file where the .next folder should be makes the write fail.
    writeFileSync(join(cwd, ".next"), "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(() => recordBuiltPage({ path: "/", source: "database", through: "" }, BUILD, cwd)).not.toThrow();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("page record: could not write"));
  });
});

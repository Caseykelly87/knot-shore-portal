import { describe, it, expect } from "vitest";
import { ESCAPE_HATCH, checkBuiltPages } from "@/lib/deploy/build-check";
import type { PageRecord } from "@/lib/deploy/build-record";

const EXPECTED = ["/", "/stores", "/stores/1"];

const rec = (path: string, source = "database"): PageRecord => ({
  path,
  source,
  through: source === "database" ? "2026-12-17" : "2025-12-31",
});

const LIVE = EXPECTED.map((p) => rec(p));
const ONE_FALLBACK = [rec("/", "portal-fixture"), rec("/stores"), rec("/stores/1")];
const production = { vercelEnv: "production", escapeHatch: undefined };

describe("checkBuiltPages on a production build", () => {
  it("passes when every expected page recorded the database", () => {
    expect(checkBuiltPages(LIVE, EXPECTED, production)).toEqual({
      ok: true,
      lines: [
        "3 of 3 prerendered data pages came from the database through 2026-12-17.",
        "The production build passes the page check.",
      ],
    });
  });

  it("reads a page rendered more than once as one page", () => {
    const outcome = checkBuiltPages([...LIVE, rec("/")], EXPECTED, production);
    expect(outcome.lines[0]).toBe("3 of 3 prerendered data pages came from the database through 2026-12-17.");
  });

  it("stops the build when a page came from fixtures, and names the page and the way out", () => {
    const outcome = checkBuiltPages(ONE_FALLBACK, EXPECTED, production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines.slice(0, 2)).toEqual([
      "2 of 3 prerendered data pages came from the database through 2026-12-17.",
      "1 came from fixtures: / (portal-fixture through 2025-12-31).",
    ]);
    expect(outcome.lines[2]).toContain("the deployment already live stays live");
    expect(outcome.lines[2]).toContain(`set ${ESCAPE_HATCH} to true for Production`);
    expect(outcome.lines[2]).toContain('"Deploying during an API outage"');
  });

  it("counts a page rendered once from the database and once from fixtures as a fixture page", () => {
    const outcome = checkBuiltPages([...LIVE, rec("/stores", "portal-fixture")], EXPECTED, production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[1]).toContain("/stores (database through 2026-12-17, portal-fixture through 2025-12-31)");
  });

  it("counts a page the API served from its own files as a fixture page", () => {
    const outcome = checkBuiltPages([rec("/", "api-fixture"), rec("/stores"), rec("/stores/1")], EXPECTED, production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[1]).toBe("1 came from fixtures: / (api-fixture through 2025-12-31).");
  });

  it("stops a build in which an expected page recorded nothing", () => {
    const outcome = checkBuiltPages([rec("/"), rec("/stores")], EXPECTED, production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[1]).toBe("1 recorded nothing about what they were built from: /stores/1.");
  });

  it("stops a build that wrote no record at all", () => {
    const outcome = checkBuiltPages([], EXPECTED, production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines.slice(0, 2)).toEqual([
      "0 of 3 prerendered data pages came from the database.",
      "3 recorded nothing about what they were built from: /, /stores, /stores/1.",
    ]);
  });

  it("ignores records of pages outside the list", () => {
    expect(checkBuiltPages([...LIVE, rec("/exceptions", "portal-fixture")], EXPECTED, production).ok).toBe(true);
  });

  it("publishes when the escape hatch is true, and says so in plain words", () => {
    const outcome = checkBuiltPages(ONE_FALLBACK, EXPECTED, { vercelEnv: "production", escapeHatch: "true" });
    expect(outcome.ok).toBe(true);
    expect(outcome.lines[2]).toBe(
      `${ESCAPE_HATCH} is true, so this production build publishes 1 of 3 data pages that were not built from the database.`,
    );
    expect(outcome.lines[3]).toContain("Remove the variable once the API is back.");
  });

  it("says the escape hatch changed nothing when every page came from the database", () => {
    const outcome = checkBuiltPages(LIVE, EXPECTED, { vercelEnv: "production", escapeHatch: " true " });
    expect(outcome.ok).toBe(true);
    expect(outcome.lines.at(-1)).toBe(`${ESCAPE_HATCH} is true but changed nothing in this build. Remove it once the API is back.`);
  });

  it.each(["1", "TRUE", "yes", "false"])("treats %s as off and says so", (value) => {
    const outcome = checkBuiltPages(ONE_FALLBACK, EXPECTED, { vercelEnv: "production", escapeHatch: value });
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toBe(`${ESCAPE_HATCH} is set to "${value}", not "true", so it is off.`);
  });

  it("treats an empty value as unset", () => {
    expect(checkBuiltPages(LIVE, EXPECTED, { vercelEnv: "production", escapeHatch: "" }).lines[0]).toBe(
      "3 of 3 prerendered data pages came from the database through 2026-12-17.",
    );
  });
});

describe("checkBuiltPages on any other build", () => {
  it("reports fixture pages on a preview build without stopping it, and says a production build would stop", () => {
    expect(checkBuiltPages(ONE_FALLBACK, EXPECTED, { vercelEnv: "preview", escapeHatch: undefined })).toEqual({
      ok: true,
      lines: [
        "2 of 3 prerendered data pages came from the database through 2026-12-17.",
        "1 came from fixtures: / (portal-fixture through 2025-12-31).",
        "This is a preview build, so the check only reports. A production build would stop here.",
      ],
    });
  });

  it("says a production build would pass when every page came from the database", () => {
    expect(checkBuiltPages(LIVE, EXPECTED, { vercelEnv: "preview", escapeHatch: undefined }).lines.at(-1)).toBe(
      "This is a preview build, so the check only reports. A production build would pass.",
    );
  });

  it("says a production build would publish when the escape hatch is on", () => {
    expect(checkBuiltPages(ONE_FALLBACK, EXPECTED, { vercelEnv: "preview", escapeHatch: "true" }).lines.at(-1)).toBe(
      `This is a preview build, so the check only reports. A production build would publish, because ${ESCAPE_HATCH} is true.`,
    );
  });

  it("only reports outside Vercel", () => {
    const outcome = checkBuiltPages([], EXPECTED, { vercelEnv: undefined, escapeHatch: undefined });
    expect(outcome.ok).toBe(true);
    expect(outcome.lines.at(-1)).toBe(
      "This is not a Vercel production build, so the check only reports. A production build would stop here.",
    );
  });
});

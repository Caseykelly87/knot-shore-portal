import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  ESCAPE_HATCH,
  checkBuiltPages,
  readPrerenderedPages,
  routeForHtmlFile,
  type BuiltPage,
} from "@/lib/deploy/build-check";

const page = (path: string, source?: string): BuiltPage => ({
  path,
  html: source
    ? `<main><div data-testid="data-freshness" data-source="${source}" data-through="${
        source === "database" ? "2026-12-17" : "2025-12-31"
      }"></div></main>`
    : "<main><h1>About</h1></main>",
});

const LIVE = [page("/", "database"), page("/stores", "database"), page("/about/etl")];
const ONE_FALLBACK = [page("/", "portal-fixture"), page("/stores", "database"), page("/about/etl")];

describe("routeForHtmlFile", () => {
  it("maps the build's HTML files to routes", () => {
    expect(routeForHtmlFile("index.html")).toBe("/");
    expect(routeForHtmlFile(join("stores", "1.html"))).toBe("/stores/1");
    expect(routeForHtmlFile(join("about", "detection-quality.html"))).toBe("/about/detection-quality");
    expect(routeForHtmlFile("_not-found.html")).toBe("/_not-found");
  });
});

describe("readPrerenderedPages", () => {
  let dir = "";
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("reads every .html file under the folder and nothing else", () => {
    dir = mkdtempSync(join(tmpdir(), "build-check-"));
    mkdirSync(join(dir, "stores"));
    writeFileSync(join(dir, "index.html"), "home");
    writeFileSync(join(dir, "index.rsc"), "payload");
    writeFileSync(join(dir, "stores", "1.html"), "store");
    writeFileSync(join(dir, "stores", "1.meta"), "{}");
    expect(readPrerenderedPages(dir)).toEqual([
      { path: "/", html: "home" },
      { path: "/stores/1", html: "store" },
    ]);
  });
});

describe("checkBuiltPages on a production build", () => {
  const production = { vercelEnv: "production", escapeHatch: undefined };

  it("passes when every data page came from the database, skipping pages without data", () => {
    expect(checkBuiltPages(LIVE, production)).toEqual({
      ok: true,
      lines: ["All 2 prerendered data pages came from the database."],
    });
  });

  it("stops the build when a page came from fixtures, and names the page and the way out", () => {
    const outcome = checkBuiltPages(ONE_FALLBACK, production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toBe(
      "1 of 2 prerendered data pages were built from fixtures, not the database: / (portal-fixture through 2025-12-31).",
    );
    expect(outcome.lines[1]).toContain("the deployment already live stays live");
    expect(outcome.lines[1]).toContain(`set ${ESCAPE_HATCH} to true for Production`);
    expect(outcome.lines[1]).toContain('"Deploying during an API outage"');
  });

  it("counts a page the API served from its own files as a fixture page", () => {
    const outcome = checkBuiltPages([page("/", "api-fixture")], production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toContain("/ (api-fixture through 2025-12-31)");
  });

  it("publishes fixture pages when the escape hatch is true, and says so in plain words", () => {
    const outcome = checkBuiltPages(ONE_FALLBACK, { vercelEnv: "production", escapeHatch: "true" });
    expect(outcome.ok).toBe(true);
    expect(outcome.lines[0]).toBe(
      `${ESCAPE_HATCH} is true, so this production build publishes 1 of 2 data pages built from fixtures ` +
        "instead of the database: / (portal-fixture through 2025-12-31).",
    );
    expect(outcome.lines[1]).toContain("Remove the variable once the API is back.");
  });

  it("says the escape hatch changed nothing when every page came from the database", () => {
    const outcome = checkBuiltPages(LIVE, { vercelEnv: "production", escapeHatch: " true " });
    expect(outcome.ok).toBe(true);
    expect(outcome.lines).toEqual([
      "All 2 prerendered data pages came from the database.",
      `${ESCAPE_HATCH} is true but changed nothing in this build. Remove it once the API is back.`,
    ]);
  });

  it.each(["1", "TRUE", "yes", "false"])("treats %s as off and says so", (value) => {
    const outcome = checkBuiltPages(ONE_FALLBACK, { vercelEnv: "production", escapeHatch: value });
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toBe(`${ESCAPE_HATCH} is set to "${value}", not "true", so it is off.`);
  });

  it("treats an empty value as unset", () => {
    expect(checkBuiltPages(LIVE, { vercelEnv: "production", escapeHatch: "" }).lines).toEqual([
      "All 2 prerendered data pages came from the database.",
    ]);
  });

  it("stops a build in which no page says what it was built from", () => {
    const outcome = checkBuiltPages([page("/about/etl")], production);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toContain("cannot tell whether the build used the database");
  });

  it("lets that build through only with the escape hatch", () => {
    const outcome = checkBuiltPages([], { vercelEnv: "production", escapeHatch: "true" });
    expect(outcome.ok).toBe(true);
    expect(outcome.lines[0]).toContain(`${ESCAPE_HATCH} is true, so this production build is published`);
  });
});

describe("checkBuiltPages on any other build", () => {
  it("reports fixture pages on a preview build without stopping it", () => {
    expect(checkBuiltPages(ONE_FALLBACK, { vercelEnv: "preview", escapeHatch: undefined })).toEqual({
      ok: true,
      lines: [
        "1 of 2 prerendered data pages came from fixtures: / (portal-fixture through 2025-12-31). " +
          "This is a preview build, so they do not stop it.",
      ],
    });
  });

  it("only reports outside Vercel", () => {
    expect(checkBuiltPages(LIVE, { vercelEnv: undefined, escapeHatch: undefined })).toEqual({
      ok: true,
      lines: ["All 2 prerendered data pages came from the database. This is not a Vercel production build, so the check only reports."],
    });
  });
});

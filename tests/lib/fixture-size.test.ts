import { readdirSync, statSync } from "fs";
import { join, relative, resolve } from "path";
import { describe, it, expect } from "vitest";

// The app loads nothing under fixtures/ that is over 1 MB. A fixture that
// grows past it (a regeneration against a wider window) must be trimmed
// again, not shipped: it would be bundled into the route that imports it.
const MAX_FIXTURE_BYTES = 1_000_000;
const ROOT = resolve(process.cwd(), "fixtures");

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)],
  );
}

describe("fixtures folder", () => {
  const files = filesUnder(ROOT);

  it("holds the files the routes and pages read", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(files.map((f) => [relative(ROOT, f).replace(/\\/g, "/"), f]))(
    "%s is no larger than 1 MB",
    (_name, file) => {
      expect(statSync(file).size).toBeLessThanOrEqual(MAX_FIXTURE_BYTES);
    },
  );
});

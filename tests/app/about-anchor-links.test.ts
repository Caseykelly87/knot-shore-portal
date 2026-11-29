import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

import { DECISIONS } from "@/lib/about/decisions";
import { LESSONS } from "@/lib/about/lessons";

/**
 * The about pages link to individual decisions and lessons by an
 * anchor derived from the entry title. Renaming an entry silently
 * breaks every link to it; this test reads every link in the about
 * pages and data files and checks that its anchor exists.
 */

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const sources = [...filesUnder("app/about"), ...filesUnder("lib/about"), "README.md"].filter((f) =>
  /\.(tsx?|md)$/.test(f),
);

function linksTo(page: "decisions" | "lessons" | "operations"): string[] {
  const re = new RegExp(`/about/${page}#([a-z0-9-]+)`, "g");
  return sources.flatMap((f) => Array.from(readFileSync(f, "utf8").matchAll(re), (m) => m[1]));
}

describe("about-page anchor links", () => {
  it("every link to a decision names an existing decision", () => {
    const anchors = new Set(
      DECISIONS.flatMap((c) => [slugify(c.name), ...c.entries.map((e) => slugify(e.title))]),
    );
    const links = linksTo("decisions");
    expect(links.length).toBeGreaterThan(10);
    const broken = links.filter((a) => !anchors.has(a));
    expect(broken).toEqual([]);
  });

  it("every link to a lesson names an existing lesson", () => {
    const anchors = new Set(LESSONS.map((l) => slugify(l.title)));
    const links = linksTo("lessons");
    expect(links.length).toBeGreaterThan(3);
    const broken = links.filter((a) => !anchors.has(a));
    expect(broken).toEqual([]);
  });

  it("every link to an operations item names an existing section or item", () => {
    const source = readFileSync("app/about/operations/page.tsx", "utf8");
    const anchors = new Set(
      Array.from(source.matchAll(/(?:title|heading): "([^"]+)"/g), (m) => slugify(m[1])),
    );
    const links = linksTo("operations");
    expect(links.length).toBeGreaterThan(3);
    expect(links.filter((a) => !anchors.has(a))).toEqual([]);
  });
});

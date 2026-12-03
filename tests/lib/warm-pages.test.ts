import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import { PAGES_TO_WARM } from "@/lib/warm-pages";
import { generateStaticParams as storeParams } from "@/app/stores/[id]/page";
import { generateStaticParams as departmentParams } from "@/app/departments/[id]/page";

/**
 * Every prerendered page built from API data must be in the warm list,
 * or the first visitor after a revalidation renders it, possibly while
 * the API is starting from zero. The platform reads the list from the
 * source text, taking the quoted paths between the name and the first
 * closing bracket, so the paths must stay literal strings there.
 */
const SOURCE = readFileSync(path.resolve(__dirname, "../../lib/warm-pages.ts"), "utf8");

/** What `sed -n '/PAGES_TO_WARM/,/]/p' | grep -o '"/[^"]*"'` extracts. */
function extractLikeThePlatform(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((l) => l.includes("PAGES_TO_WARM"));
  if (start === -1) return [];
  // sed checks the end pattern from the line after the start line.
  let end = start + 1;
  while (end < lines.length && !lines[end].includes("]")) end++;
  return lines
    .slice(start, end + 1)
    .flatMap((l) => l.match(/"\/[^"]*"/g) ?? [])
    .map((q) => q.slice(1, -1));
}

describe("the warm list", () => {
  it("covers every drilldown the build prerenders", () => {
    const built = [
      ...storeParams().map((p) => `/stores/${p.id}`),
      ...departmentParams().map((p) => `/departments/${p.id}`),
    ];
    expect(PAGES_TO_WARM.filter((p) => /^\/(stores|departments)\/\d+$/.test(p))).toEqual(built);
  });

  it("reads the same from the source text as from the module", () => {
    expect(extractLikeThePlatform(SOURCE)).toEqual([...PAGES_TO_WARM]);
  });
});

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

/**
 * The chain is data: it grows by two stores a year, and the offline
 * copy holds a different chain from the reference one the ETL keeps. A
 * store count written into the copy ("eight stores", "an 8-store chain")
 * goes stale the day a store opens. Counts on the pages come from the
 * data instead. This scans the page sources, the about texts and the
 * READMEs for a number written before "stores" or "locations", or used
 * as "N-store". "store-days" and "one store" are not counts of the chain
 * and are not matched. The CHANGELOG is history and is not scanned.
 */
const NUMBER = String.raw`(?:\d[\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty)`;
const STORE_COUNT = new RegExp(
  String.raw`\b${NUMBER}(?:\s+|-)(?:open\s+)?(?:stores|locations)\b|\b${NUMBER}-store\b`,
  "i",
);

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const sources = [
  ...filesUnder("app"),
  ...filesUnder("components"),
  ...filesUnder("lib/about"),
  "README.md",
  "CONTRIBUTING.md",
  "__TESTING_NOTES.md",
  "scripts/README.md",
].filter((f) => /\.(tsx?|md)$/.test(f));

// JSX wraps prose across lines, so compare with whitespace collapsed.
const flatten = (text: string) => text.replace(/\s+/g, " ");

describe("the pattern", () => {
  it.each(["eight stores", "8 stores", "an 8-store chain", "24 open stores", "Eight locations", "twenty stores"])(
    "catches %j",
    (phrase) => expect(STORE_COUNT.test(phrase)).toBe(true),
  );

  it.each(["16,081 store-days", "one store", "100 store-days", "every store", "{count} stores", "8 x 10 x 731"])(
    "leaves %j alone",
    (phrase) => expect(STORE_COUNT.test(phrase)).toBe(false),
  );
});

describe("copy states no store count", () => {
  it.each(sources)("%s", (file) => {
    const match = flatten(readFileSync(file, "utf8")).match(STORE_COUNT);
    expect(match?.[0] ?? null).toBeNull();
  });
});

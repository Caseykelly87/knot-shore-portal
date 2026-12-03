import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

/**
 * The public site runs in online mode against the API on Cloud Run, and
 * the daily job loads the database. A page that called the site
 * fixtures-only or the hosted pipeline undeployed would contradict the
 * "Live Mode" footer above it. This scans the about sources and the
 * README for the short list of phrases that make that claim; it does
 * not pin any other copy.
 */
const STALE_PHRASES = [
  "not deployed",
  "designed but not",
  "is the portal alone",
  "what the public deployment runs",
  "what Vercel runs today",
  "public Vercel deployment runs offline",
  "Offline mode as the public-deploy default",
];

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const sources = [...filesUnder("app/about"), ...filesUnder("lib/about"), "README.md"].filter((f) =>
  /\.(tsx?|md)$/.test(f),
);

// JSX wraps prose across lines, so compare with whitespace collapsed.
const flatten = (text: string) => text.replace(/\s+/g, " ").toLowerCase();

describe("about pages and README describe the deployment as it is", () => {
  it.each(sources)("%s has none of the stale deployment phrases", (file) => {
    const text = flatten(readFileSync(file, "utf8"));
    const found = STALE_PHRASES.filter((p) => text.includes(flatten(p)));
    expect(found).toEqual([]);
  });
});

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

/**
 * Statements that describe a design the platform no longer has: SQLite
 * or committed parquet as the grocery store, the API filtering parquet
 * files with pandas on every request, one mart read, and no scheduler.
 * The grocery rows are in Postgres and the daily job runs on a schedule.
 * Compared lower-cased, with whitespace collapsed.
 */
const STALE_ARCHITECTURE = [
  "sqlite as the macro pipeline",
  "committed parquet files for the grocery data",
  "it does not have a scheduler",
  "a scheduler for the macro pipeline",
  "one in-memory copy of each grocery file",
  "the current sqlite-by-default",
  "parquet committed to git",
  "reads the file through the cache",
  "pandas filters and pages",
  "grocery endpoints read the canonical parquet files",
  "with mounted parquet volumes",
  "the cache holds one copy per file",
  "each file is cached in memory",
  "filters with pandas on every request",
  "scheduled for 11:23 utc",
  "the macro pipeline needs a scheduler",
  "no schedule is configured",
  "seven mart tables",
  "the api reads one mart",
  "nothing else depends on the warehouse",
  "no background job scheduling",
  "pandas work on an in-memory frame",
  "each grocery file is read live or from a bundled copy",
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
  it.each(sources)("%s has none of the stale deployment or architecture phrases", (file) => {
    const text = flatten(readFileSync(file, "utf8"));
    const found = [...STALE_PHRASES, ...STALE_ARCHITECTURE].filter((p) => text.includes(flatten(p)));
    expect(found).toEqual([]);
  });
});

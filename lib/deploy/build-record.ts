/**
 * The record of what each prerendered page was built from, written while
 * `next build` renders the pages and read by the page check after the
 * build (lib/deploy/build-check.ts).
 *
 * The check cannot read the prerendered HTML: on Vercel the build's
 * output is arranged by Vercel's own build step, and .next/server/app
 * held no data page when the check ran there. So the freshness line
 * (components/DataFreshness.tsx), the one element every data page
 * renders to say what it was built from, also writes one line here for
 * its page, during the build only. Outside `next build` it writes
 * nothing.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PageSource } from "./page-source";

/** The record, relative to the project folder. `next build` empties .next first, so each build starts a new one. */
export const PAGE_RECORD_FILE = path.join(".next", "page-sources.jsonl");

/** The value Next gives NEXT_PHASE while `next build` runs. */
const BUILD_PHASE = "phase-production-build";

export interface PageRecord extends PageSource {
  /** The page's route, such as "/" or "/stores/1". */
  path: string;
}

/**
 * Append one line for a page while `next build` renders it. A failure to
 * write is logged and otherwise ignored: the page check then finds the
 * page missing and stops a production build.
 */
export function recordBuiltPage(
  record: PageRecord,
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): void {
  if (env.NEXT_PHASE !== BUILD_PHASE) return;
  const file = path.join(cwd, PAGE_RECORD_FILE);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify(record)}\n`);
  } catch (err) {
    console.warn(`page record: could not write ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Every line of the record, or [] when the build wrote none. A line that is not a record is skipped. */
export function readPageRecords(cwd: string = process.cwd()): PageRecord[] {
  const file = path.join(cwd, PAGE_RECORD_FILE);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap((line) => {
      try {
        const value = JSON.parse(line) as Partial<PageRecord>;
        return typeof value.path === "string" && typeof value.source === "string"
          ? [{ path: value.path, source: value.source, through: typeof value.through === "string" ? value.through : "" }]
          : [];
      } catch {
        return [];
      }
    });
}

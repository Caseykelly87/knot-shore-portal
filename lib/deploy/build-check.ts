/**
 * The check after `next build` on Vercel: a production build whose
 * prerendered data pages came from fixtures is stopped, so the
 * deployment already live stays live.
 *
 * It reads the record the build writes as it renders each page
 * (lib/deploy/build-record.ts) and expects one for every page the build
 * prerenders (PRERENDERED_DATA_PAGES). A page built from the portal's
 * fixtures or from the API's bundled files is a fixture page; a page
 * with no record is missing, which also covers a build that wrote no
 * record at all.
 *
 * Only a production build (VERCEL_ENV=production) is stopped. Any other
 * build reports what it found, says what a production build would do,
 * and goes on, so a preview still builds while the API is down.
 *
 * PUBLISH_FIXTURE_PAGES=true is the escape hatch for a real API outage:
 * the production build then publishes on purpose, and the log says so.
 * Any other value leaves the check on.
 */

import type { PageRecord } from "./build-record";
import { describeSources, pageVerdict, type PageSource } from "./page-source";

/** The variable that lets a production build publish fixture pages. */
export const ESCAPE_HATCH = "PUBLISH_FIXTURE_PAGES";

export interface CheckSettings {
  /** VERCEL_ENV: "production", "preview", "development" or unset. */
  vercelEnv: string | undefined;
  /** The escape hatch's raw value. */
  escapeHatch: string | undefined;
}

export interface CheckOutcome {
  /** false stops the build. */
  ok: boolean;
  /** Plain sentences for the build log, in order. */
  lines: string[];
}

interface PageFinding {
  path: string;
  sources: PageSource[];
}

function listed(pages: PageFinding[]): string {
  return pages.map((p) => `${p.path} (${describeSources(p.sources)})`).join("; ");
}

export function checkBuiltPages(
  records: PageRecord[],
  expected: readonly string[],
  settings: CheckSettings,
): CheckOutcome {
  const lines: string[] = [];
  const hatch = settings.escapeHatch?.trim();
  const hatchOn = hatch === "true";
  if (hatch && !hatchOn) {
    lines.push(`${ESCAPE_HATCH} is set to "${hatch}", not "true", so it is off.`);
  }

  const byPath = new Map<string, PageSource[]>();
  for (const { path, source, through } of records) {
    byPath.set(path, [...(byPath.get(path) ?? []), { source, through }]);
  }
  const found: PageFinding[] = expected.filter((p) => byPath.has(p)).map((p) => ({ path: p, sources: byPath.get(p)! }));
  const fixture = found.filter((p) => pageVerdict(p.sources) === "fixture");
  const database = found.filter((p) => pageVerdict(p.sources) === "database");
  const missing = expected.filter((p) => !byPath.has(p));
  const total = expected.length;

  const through = Array.from(new Set(database.flatMap((p) => p.sources.map((s) => s.through)))).join(", ");
  lines.push(
    `${database.length} of ${total} prerendered data pages came from the database` +
      (database.length > 0 ? ` through ${through}.` : "."),
  );
  if (fixture.length > 0) lines.push(`${fixture.length} came from fixtures: ${listed(fixture)}.`);
  if (missing.length > 0) {
    lines.push(`${missing.length} recorded nothing about what they were built from: ${missing.join(", ")}.`);
  }
  const clean = fixture.length === 0 && missing.length === 0;

  if (settings.vercelEnv !== "production") {
    const where = settings.vercelEnv ? `a ${settings.vercelEnv} build` : "not a Vercel production build";
    lines.push(
      `This is ${where}, so the check only reports. A production build would ` +
        (clean ? "pass." : hatchOn ? `publish, because ${ESCAPE_HATCH} is true.` : "stop here."),
    );
    return { ok: true, lines };
  }

  if (clean) {
    lines.push("The production build passes the page check.");
    if (hatchOn) lines.push(`${ESCAPE_HATCH} is true but changed nothing in this build. Remove it once the API is back.`);
    return { ok: true, lines };
  }

  if (hatchOn) {
    lines.push(
      `${ESCAPE_HATCH} is true, so this production build publishes ${fixture.length + missing.length} of ${total} ` +
        "data pages that were not built from the database.",
      "Each fixture page says so on the page. Next renders it from the API again on the first visit after 5 " +
        "minutes, and the daily job's revalidate renders them all. Remove the variable once the API is back.",
    );
    return { ok: true, lines };
  }

  lines.push(
    "The production build stops here, so the deployment already live stays live. Redeploy once the API " +
      `answers. To publish these pages anyway during an API outage, set ${ESCAPE_HATCH} to true for ` +
      'Production in Vercel and redeploy (README, "Deploying during an API outage").',
  );
  return { ok: false, lines };
}

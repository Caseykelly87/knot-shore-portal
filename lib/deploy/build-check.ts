/**
 * The check after `next build` on Vercel: a production build whose
 * prerendered data pages came from fixtures is stopped, so the
 * deployment already live stays live.
 *
 * It reads the prerendered HTML in .next/server/app and asks each page
 * what it was built from (lib/deploy/page-source.ts). Pages without a
 * freshness element, such as the about pages and the error pages, carry
 * no data and are skipped.
 *
 * Only a production build (VERCEL_ENV=production) is stopped. Any other
 * build reports what it found and goes on, so a preview still builds
 * while the API is down.
 *
 * PUBLISH_FIXTURE_PAGES=true is the escape hatch for a real API outage:
 * the production build then publishes its fixture pages on purpose, and
 * the log says so. Any other value leaves the check on.
 */

import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { describeSources, pageVerdict, readPageSources, type PageSource } from "./page-source";

/** The variable that lets a production build publish fixture pages. */
export const ESCAPE_HATCH = "PUBLISH_FIXTURE_PAGES";

export interface BuiltPage {
  /** The route, such as "/" or "/stores/1". */
  path: string;
  html: string;
}

/** "index.html" is "/", "stores/1.html" is "/stores/1", on any platform's separator. */
export function routeForHtmlFile(relativePath: string): string {
  const parts = relativePath.split(sep).join("/").replace(/\.html$/, "").split("/");
  if (parts[parts.length - 1] === "index") parts.pop();
  return `/${parts.join("/")}`;
}

/** Every .html file under the build's app folder, as a route and its HTML. */
export function readPrerenderedPages(appDir: string): BuiltPage[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".html")) files.push(path);
    }
  };
  walk(appDir);
  return files
    .map((file) => ({ path: routeForHtmlFile(relative(appDir, file)), html: readFileSync(file, "utf8") }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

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

function listed(pages: Array<{ path: string; sources: PageSource[] }>): string {
  return pages.map((p) => `${p.path} (${describeSources(p.sources)})`).join("; ");
}

export function checkBuiltPages(pages: BuiltPage[], settings: CheckSettings): CheckOutcome {
  const lines: string[] = [];
  const hatch = settings.escapeHatch?.trim();
  const hatchOn = hatch === "true";
  if (hatch && !hatchOn) {
    lines.push(`${ESCAPE_HATCH} is set to "${hatch}", not "true", so it is off.`);
  }

  const read = pages.map((p) => ({ path: p.path, sources: readPageSources(p.html) }));
  const data = read.filter((p) => pageVerdict(p.sources) !== "unmarked");
  const fixture = data.filter((p) => pageVerdict(p.sources) === "fixture");
  const production = settings.vercelEnv === "production";

  if (!production) {
    const where = settings.vercelEnv ? `a ${settings.vercelEnv} build` : "not a Vercel production build";
    lines.push(
      fixture.length === 0
        ? `All ${data.length} prerendered data pages came from the database. This is ${where}, so the check only reports.`
        : `${fixture.length} of ${data.length} prerendered data pages came from fixtures: ${listed(fixture)}. ` +
            `This is ${where}, so they do not stop it.`,
    );
    return { ok: true, lines };
  }

  if (data.length === 0) {
    if (hatchOn) {
      lines.push(
        `${ESCAPE_HATCH} is true, so this production build is published although no prerendered page ` +
          "says what it was built from. Remove the variable once the API is back.",
      );
      return { ok: true, lines };
    }
    lines.push(
      "No prerendered page says what it was built from, so this check cannot tell whether the build " +
        "used the database. The build stops here and the deployment already live stays live.",
    );
    return { ok: false, lines };
  }

  if (fixture.length === 0) {
    lines.push(`All ${data.length} prerendered data pages came from the database.`);
    if (hatchOn) {
      lines.push(`${ESCAPE_HATCH} is true but changed nothing in this build. Remove it once the API is back.`);
    }
    return { ok: true, lines };
  }

  if (hatchOn) {
    lines.push(
      `${ESCAPE_HATCH} is true, so this production build publishes ${fixture.length} of ${data.length} ` +
        `data pages built from fixtures instead of the database: ${listed(fixture)}.`,
      "Each says so on the page. Next renders it from the API again on the first visit after 5 minutes, " +
        "and the daily job's revalidate renders them all. Remove the variable once the API is back.",
    );
    return { ok: true, lines };
  }

  lines.push(
    `${fixture.length} of ${data.length} prerendered data pages were built from fixtures, not the database: ` +
      `${listed(fixture)}.`,
    "The build stops here, so the deployment already live stays live. Redeploy once the API answers. " +
      `To publish these pages anyway during an API outage, set ${ESCAPE_HATCH} to true for Production ` +
      'in Vercel and redeploy (README, "Deploying during an API outage").',
  );
  return { ok: false, lines };
}

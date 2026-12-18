/**
 * Runs after `next build` on Vercel (vercel.json, `pnpm build:deploy`):
 * stops a production build whose prerendered data pages came from
 * fixtures, unless PUBLISH_FIXTURE_PAGES is true (lib/deploy/build-check.ts).
 *
 *   pnpm check-build-pages
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { checkBuiltPages, ESCAPE_HATCH, readPrerenderedPages } from "../lib/deploy/build-check";

const appDir = path.join(process.cwd(), ".next", "server", "app");
const pages = existsSync(appDir) ? readPrerenderedPages(appDir) : [];
if (!existsSync(appDir)) {
  console.log(`check-build-pages: ${appDir} does not exist; run this after next build.`);
}
const outcome = checkBuiltPages(pages, {
  vercelEnv: process.env.VERCEL_ENV,
  escapeHatch: process.env[ESCAPE_HATCH],
});
for (const line of outcome.lines) console.log(`check-build-pages: ${line}`);
process.exit(outcome.ok ? 0 : 1);

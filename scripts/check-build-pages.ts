/**
 * Runs after `next build` on Vercel (vercel.json, `pnpm build:deploy`):
 * reads the record the build wrote of what each page was built from, and
 * stops a production build when a prerendered data page came from
 * fixtures or recorded nothing, unless PUBLISH_FIXTURE_PAGES is true
 * (lib/deploy/build-check.ts).
 *
 *   pnpm check-build-pages
 */

import { checkBuiltPages, ESCAPE_HATCH } from "../lib/deploy/build-check";
import { readPageRecords } from "../lib/deploy/build-record";
import { PRERENDERED_DATA_PAGES } from "../lib/deploy/prerendered-pages";

const outcome = checkBuiltPages(readPageRecords(), PRERENDERED_DATA_PAGES, {
  vercelEnv: process.env.VERCEL_ENV,
  escapeHatch: process.env[ESCAPE_HATCH],
});
for (const line of outcome.lines) console.log(`check-build-pages: ${line}`);
process.exit(outcome.ok ? 0 : 1);

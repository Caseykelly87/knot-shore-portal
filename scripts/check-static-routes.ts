/**
 * Runs after `next build` in CI: fails when a public page stopped being
 * prerendered or loads the sign-in library (lib/deploy/static-routes.ts).
 *
 *   pnpm check-static-routes
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { checkStaticRoutes } from "../lib/deploy/static-routes";

const NEXT_DIR = path.join(process.cwd(), ".next");

function readJson(file: string): unknown {
  const full = path.join(NEXT_DIR, file);
  if (!existsSync(full)) {
    console.error(`check-static-routes: ${full} is missing; run pnpm build first.`);
    process.exit(1);
  }
  return JSON.parse(readFileSync(full, "utf8"));
}

const appPathRoutes = readJson("app-path-routes-manifest.json") as Record<string, string>;
const prerender = readJson("prerender-manifest.json") as {
  routes: Record<string, unknown>;
  dynamicRoutes: Record<string, unknown>;
};

const outcome = checkStaticRoutes({ appPathRoutes, prerender }, (appPath) => {
  const file = path.join(NEXT_DIR, "server", "app", `${appPath}_client-reference-manifest.js`);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
});
for (const line of outcome.lines) console.log(`check-static-routes: ${line}`);
process.exit(outcome.ok ? 0 : 1);

/**
 * Reads every prerendered data page from a deployed portal once, without
 * revalidating, and exits 1 when any page was built from fixtures or
 * cannot be read (lib/deploy/deployed-pages.ts). The deploy-check
 * workflow runs it after each production deployment.
 *
 *   PORTAL_URL=https://knot-shore-portal.vercel.app pnpm check-deployed-pages
 */

import { checkDeployedPages } from "../lib/deploy/deployed-pages";

async function main(): Promise<number> {
  const portalUrl = process.env.PORTAL_URL;
  if (!portalUrl) {
    console.log("check-deployed-pages: PORTAL_URL is not set.");
    return 1;
  }
  const outcome = await checkDeployedPages(portalUrl, {
    fetch: (url, timeoutMs) =>
      fetch(url, {
        cache: "no-store",
        redirect: "follow",
        headers: { "user-agent": "knot-shore-deploy-check" },
        signal: AbortSignal.timeout(timeoutMs),
      }),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  for (const line of outcome.lines) console.log(`check-deployed-pages: ${line}`);
  return outcome.ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.log(`check-deployed-pages: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  },
);

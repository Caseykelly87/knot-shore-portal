/**
 * Runs before `next build` on Vercel (vercel.json, `pnpm build:deploy`):
 * asks the API's /health until it answers 200, for at most a minute, so
 * the build's prerender meets an API that is already up. It never fails
 * the build; the page check after the build decides whether a production
 * build may be published (lib/deploy/build-check.ts).
 *
 *   pnpm wake-api
 */

import { wakeApi } from "../lib/deploy/wake-api";
import { ESCAPE_HATCH } from "../lib/deploy/build-check";

async function main(): Promise<void> {
  if (process.env[ESCAPE_HATCH]?.trim() === "true") {
    console.log(
      `wake-api: ${ESCAPE_HATCH} is true, so a production build may publish pages built from fixtures.`,
    );
  }
  if (process.env.API_MODE !== "online") {
    console.log("wake-api: skipped, because API_MODE is not online and the build reads no API.");
    return;
  }
  const baseUrl = process.env.API_BASE_URL;
  if (!baseUrl) {
    console.log("wake-api: skipped, because API_BASE_URL is not set.");
    return;
  }
  const result = await wakeApi(baseUrl, {
    fetch: (url, timeoutMs) => fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) }),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  console.log(`wake-api: ${result.message}.`);
}

main().catch((err: unknown) => {
  // The wake is a courtesy to the build; an error in it must not stop one.
  console.log(`wake-api: stopped early (${err instanceof Error ? err.message : String(err)}); the build goes on.`);
});

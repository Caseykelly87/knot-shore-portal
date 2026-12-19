/**
 * The data pages a build prerenders: the build's warm list without
 * /exceptions, which renders on each request and so is never published
 * from a build. The page check after the build expects a record for each
 * (lib/deploy/build-check.ts), and the deploy check reads each from the
 * production address (lib/deploy/deployed-pages.ts).
 */

import { PAGES_TO_WARM } from "../warm-pages";

export const PRERENDERED_DATA_PAGES: readonly string[] = PAGES_TO_WARM.filter((p) => p !== "/exceptions");

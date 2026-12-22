/**
 * The check after `next build` in CI that the public pages stayed as
 * cached as before signed-in triage arrived: every public page is
 * prerendered (static, or ISR from generateStaticParams), except the
 * pages that render per request on purpose, and no public page's client
 * bundle includes the sign-in library.
 *
 * It reads three things the build writes: the app path to route map
 * (.next/app-path-routes-manifest.json), the prerender manifest
 * (.next/prerender-manifest.json) and each page's client reference
 * manifest. Pure apart from what the caller passes in.
 */

import { isTriagePath } from "../auth/config";

/** Public pages that render on each request by design: their view is in the URL. */
export const PER_REQUEST_PUBLIC_ROUTES: readonly string[] = ["/exceptions"];

/** What marks the sign-in library in a client reference manifest. */
const SIGN_IN_LIBRARY = "@clerk";

export interface BuildManifests {
  /** app path ("/stores/[id]/page") to route ("/stores/[id]"). */
  appPathRoutes: Record<string, string>;
  /** Routes prerendered as such, and dynamic routes prerendered from generateStaticParams. */
  prerender: { routes: Record<string, unknown>; dynamicRoutes: Record<string, unknown> };
}

export interface StaticRoutesOutcome {
  ok: boolean;
  lines: string[];
}

/**
 * readClientManifest returns a page's client reference manifest as text,
 * or null when the build wrote none.
 */
export function checkStaticRoutes(
  manifests: BuildManifests,
  readClientManifest: (appPath: string) => string | null,
): StaticRoutesOutcome {
  const problems: string[] = [];
  let prerendered = 0;
  let perRequest = 0;
  let privateRoutes = 0;

  const pages = Object.entries(manifests.appPathRoutes)
    .filter(([appPath]) => appPath.endsWith("/page"))
    .sort(([, a], [, b]) => a.localeCompare(b));

  for (const [appPath, route] of pages) {
    if (isTriagePath(route)) {
      privateRoutes += 1;
      continue;
    }
    const manifest = readClientManifest(appPath);
    if (manifest === null) {
      problems.push(`${route} has no client reference manifest, so its bundle could not be checked.`);
    } else if (manifest.includes(SIGN_IN_LIBRARY)) {
      problems.push(`${route} loads the sign-in library; only /triage may.`);
    }
    if (PER_REQUEST_PUBLIC_ROUTES.includes(route)) {
      perRequest += 1;
      continue;
    }
    if (route in manifests.prerender.routes || route in manifests.prerender.dynamicRoutes) {
      prerendered += 1;
    } else {
      problems.push(`${route} is no longer prerendered: it would render on every request.`);
    }
  }

  const lines = [
    `${prerendered} public pages are prerendered, ${perRequest} render per request by design (${PER_REQUEST_PUBLIC_ROUTES.join(", ")}), ${privateRoutes} are triage pages.`,
    ...problems,
    problems.length === 0 ? "Every public page is as cached as before and loads no sign-in library." : "The static route check failed.",
  ];
  return { ok: problems.length === 0, lines };
}

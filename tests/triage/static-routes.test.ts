import { describe, it, expect } from "vitest";
import { checkStaticRoutes, type BuildManifests } from "@/lib/deploy/static-routes";

const manifests = (overrides: Partial<BuildManifests["prerender"]> = {}): BuildManifests => ({
  appPathRoutes: {
    "/(dashboard)/page": "/",
    "/stores/[id]/page": "/stores/[id]",
    "/exceptions/page": "/exceptions",
    "/api/health/route": "/api/health",
    "/triage/page": "/triage",
    "/triage/sign-in/[[...sign-in]]/page": "/triage/sign-in/[[...sign-in]]",
  },
  prerender: { routes: { "/": {} }, dynamicRoutes: { "/stores/[id]": {} }, ...overrides },
});

const clean = () => "{}";

describe("checkStaticRoutes", () => {
  it("passes when every public page is prerendered or per request by design and none loads the sign-in library", () => {
    const outcome = checkStaticRoutes(manifests(), (appPath) => (appPath.startsWith("/triage") ? '"@clerk/nextjs"' : "{}"));
    expect(outcome).toEqual({
      ok: true,
      lines: [
        "2 public pages are prerendered, 1 render per request by design (/exceptions), 2 are triage pages.",
        "Every public page is as cached as before and loads no sign-in library.",
      ],
    });
  });

  it("fails when a public page renders per request", () => {
    const outcome = checkStaticRoutes(manifests({ routes: {} }), clean);
    expect(outcome.ok).toBe(false);
    expect(outcome.lines).toContain("/ is no longer prerendered: it would render on every request.");
  });

  it("fails when a public page loads the sign-in library, /exceptions included", () => {
    const outcome = checkStaticRoutes(manifests(), (appPath) => (appPath === "/exceptions/page" ? "node_modules/@clerk/x" : "{}"));
    expect(outcome.ok).toBe(false);
    expect(outcome.lines).toContain("/exceptions loads the sign-in library; only /triage may.");
  });

  it("fails when a page's client manifest is missing", () => {
    const outcome = checkStaticRoutes(manifests(), (appPath) => (appPath === "/(dashboard)/page" ? null : "{}"));
    expect(outcome.ok).toBe(false);
    expect(outcome.lines.at(-1)).toBe("The static route check failed.");
  });
});

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Public pages stay cookie-free and cached only while the sign-in
 * library, cookie reads and request-header reads stay inside triage.
 * This scans the source: app/, components/, lib/ and the root files.
 */

const ROOT = path.resolve(__dirname, "../..");
const ALLOWED = [/^app\/triage\//, /^lib\/auth\//, /^proxy\.ts$/];
const SKIP_DIRS = new Set(["node_modules", ".next", "coverage", "generated"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (SKIP_DIRS.has(name)) return [];
    if (statSync(path.join(ROOT, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx|mjs|js)$/.test(name) ? [rel] : [];
  });
}

const ROOT_FILES = readdirSync(ROOT).filter((name) => /\.(ts|tsx|mjs|js)$/.test(name) && statSync(path.join(ROOT, name)).isFile());
const FILES = [...ROOT_FILES, ...sourceFiles("app"), ...sourceFiles("components"), ...sourceFiles("lib")];
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const allowed = (file: string) => ALLOWED.some((re) => re.test(file));

/** An import of the module: static, dynamic, re-export or require. */
function importsModule(source: string, module: RegExp): boolean {
  const spec = module.source;
  return new RegExp(`(?:from\\s+|import\\s*\\(\\s*|require\\s*\\(\\s*|import\\s+)["']${spec}`).test(source);
}

describe("the sign-in boundary", () => {
  it("finds the files it scans, the triage ones included", () => {
    expect(FILES).toContain("proxy.ts");
    expect(FILES).toContain("app/triage/layout.tsx");
    expect(FILES).toContain("app/layout.tsx");
    expect(FILES.length).toBeGreaterThan(100);
  });

  it("imports the sign-in library only in app/triage, lib/auth and proxy.ts", () => {
    const offenders = FILES.filter((f) => !allowed(f) && importsModule(read(f), /@clerk\//));
    expect(offenders).toEqual([]);
  });

  it("reads cookies and request headers through next/headers only in app/triage, lib/auth and proxy.ts", () => {
    const offenders = FILES.filter((f) => !allowed(f) && importsModule(read(f), /next\/headers/));
    expect(offenders).toEqual([]);
  });

  it("reads no cookie anywhere outside app/triage, lib/auth and proxy.ts", () => {
    const cookieRead = /document\.cookie|\.cookies\b|\bcookies\s*\(/;
    const offenders = FILES.filter((f) => !allowed(f) && cookieRead.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it("keeps the sign-in provider out of the root layout", () => {
    const layout = read("app/layout.tsx");
    expect(layout).not.toMatch(/ClerkProvider|@clerk/);
    expect(read("app/triage/layout.tsx")).toMatch(/<ClerkProvider/);
  });

  it("shows the header's Sign in link from the build's setting, the same for every visitor", () => {
    expect(read("app/layout.tsx")).toContain("<TopNav showSignIn={isTriageEnabled()} />");
  });

  it("keeps the server-only triage modules out of client components", () => {
    const serverOnly = /@\/lib\/(triage-api|triage-actions|auth\/session|auth\/demo-account)["']/;
    const offenders = FILES.filter((f) => {
      const source = read(f);
      if (!/^\s*["']use client["']/.test(source)) return false;
      // A type-only import is erased from the bundle.
      return source
        .split("\n")
        .some((line) => serverOnly.test(line) && !/^\s*import\s+type\b/.test(line));
    });
    expect(offenders).toEqual([]);
  });

  it("calls the triage API with no cache tag, data cache or revalidation", () => {
    const triageSources = FILES.filter((f) => /^app\/triage\//.test(f) || f === "lib/triage-api.ts" || /^lib\/auth\//.test(f));
    for (const f of triageSources) {
      const source = read(f);
      expect(source, f).not.toMatch(/unstable_cache|revalidateTag|revalidatePath|updateTag|DATA_CACHE_TAG|knot-shore-data/);
    }
    expect(read("lib/triage-api.ts")).toMatch(/cache: "no-store"/);
  });
});

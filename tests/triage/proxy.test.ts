// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";

// A stand-in for the sign-in library's middleware: it calls the handler
// with an auth function whose user the test sets, records the options it
// was given, and otherwise passes the request on.
const clerk = vi.hoisted(() => ({
  userId: null as string | null,
  options: [] as unknown[],
  created: 0,
  // The verdict headers the real middleware puts on its response.
  verdict: null as Record<string, string> | null,
}));
const { logger } = vi.hoisted(() => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/logger", () => ({ logger }));
vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: (
    handler: (auth: () => Promise<{ userId: string | null }>, req: NextRequest) => Promise<Response | void>,
    options: (req: NextRequest) => unknown,
  ) => {
    clerk.created += 1;
    return async (req: NextRequest) => {
      clerk.options.push(options(req));
      const response = (await handler(async () => ({ userId: clerk.userId }), req)) ?? NextResponse.next();
      for (const [k, v] of Object.entries(clerk.verdict ?? {})) response.headers.set(k, v);
      return response;
    };
  },
}));

import proxy, { config } from "@/proxy";

const event = {} as NextFetchEvent;
const ENV_KEYS = ["TRIAGE_ENABLED", "TRIAGE_ORIGIN", "VERCEL_ENV"] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.TRIAGE_ENABLED = "true";
  delete process.env.TRIAGE_ORIGIN;
  delete process.env.VERCEL_ENV;
  clerk.userId = null;
  clerk.options = [];
  clerk.verdict = null;
  logger.error.mockReset();
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const run = (url: string) => proxy(new NextRequest(url), event);

describe("the proxy matcher", () => {
  it("names /triage and its subpaths only", () => {
    expect(config.matcher).toEqual(["/triage/:path*"]);
  });

  it.each(["/triage", "/triage/", "/triage/sign-in", "/triage/exceptions/2026-12-01/3/revenue_band", "/triage/orphans"])(
    "runs on %s",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    },
  );

  it.each(["/", "/exceptions", "/stores/1", "/about", "/api/health", "/pipeline", "/triage-notes", "/_next/static/x.js"])(
    "does not run on the public route %s",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    },
  );
});

describe("with triage off", () => {
  it("answers 404 without setting up the sign-in library", async () => {
    delete process.env.TRIAGE_ENABLED;
    const before = clerk.created;
    const res = await run("https://knotshore.caseykelly.dev/triage");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(clerk.created).toBe(before);
    expect(clerk.options).toEqual([]);
  });

  it("treats any value but true as off", async () => {
    process.env.TRIAGE_ENABLED = "1";
    expect((await run("https://knotshore.caseykelly.dev/triage/sign-in")).status).toBe(404);
    expect(clerk.options).toEqual([]);
  });
});

describe("the canonical address", () => {
  it("sends a production request on the Vercel address to the canonical origin with a 308", async () => {
    process.env.VERCEL_ENV = "production";
    const res = await run("https://knot-shore-portal.vercel.app/triage/orphans?x=1");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://knotshore.caseykelly.dev/triage/orphans?x=1");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(clerk.options).toEqual([]);
  });

  it("uses TRIAGE_ORIGIN when it is set", async () => {
    process.env.VERCEL_ENV = "production";
    process.env.TRIAGE_ORIGIN = "https://triage.example.test/";
    const res = await run("https://knotshore.caseykelly.dev/triage");
    expect(res.headers.get("location")).toBe("https://triage.example.test/triage");
  });

  it("keeps the canonical origin itself", async () => {
    process.env.VERCEL_ENV = "production";
    clerk.userId = "user_1";
    const res = await run("https://knotshore.caseykelly.dev/triage");
    expect(res.status).toBe(200);
    expect(clerk.options).toEqual([expect.objectContaining({ authorizedParties: ["https://knotshore.caseykelly.dev"] })]);
  });

  it.each(["preview", "development", undefined])("lets a %s deployment keep its own host", async (env) => {
    if (env) process.env.VERCEL_ENV = env;
    clerk.userId = "user_1";
    const res = await run("https://knot-shore-portal-git-feat-x.vercel.app/triage");
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(clerk.options[0]).toMatchObject({
      authorizedParties: ["https://knotshore.caseykelly.dev", "https://knot-shore-portal-git-feat-x.vercel.app"],
      signInUrl: "/triage/sign-in",
    });
  });
});

describe("the sign-in check", () => {
  it("sends a signed-out visit to a triage page to the sign-in page", async () => {
    const res = await run("http://localhost:3000/triage/exceptions/2026-12-01/3/revenue_band");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/triage/sign-in");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("lets a signed-out visitor open the sign-in page and its later steps", async () => {
    for (const url of ["http://localhost:3000/triage/sign-in", "http://localhost:3000/triage/sign-in/sso-callback"]) {
      const res = await run(url);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("passes a signed-in request on, private and not stored", async () => {
    clerk.userId = "user_1";
    const res = await run("http://localhost:3000/triage");
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("a sign-in check that fails because of the portal's settings", () => {
  it("logs one configuration error, with the status and reason only, and still redirects", async () => {
    clerk.verdict = { "x-clerk-auth-status": "signed-out", "x-clerk-auth-reason": "unexpected-error" };
    const res = await proxy(new NextRequest("https://knotshore.caseykelly.dev/triage", { method: "GET" }), event);
    expect(res.status).toBe(307);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error.mock.calls[0][0]).toEqual({
      event: "triage_auth_configuration_problem",
      auth_status: "signed-out",
      auth_reason: "unexpected-error",
      method: "GET",
    });
    expect(logger.error.mock.calls[0][1]).toContain("CLERK_SECRET_KEY");
  });

  it("logs it for a server action post to the sign-in page too", async () => {
    clerk.verdict = { "x-clerk-auth-status": "signed-out", "x-clerk-auth-reason": "jwk-kid-mismatch" };
    await proxy(new NextRequest("https://knotshore.caseykelly.dev/triage/sign-in", { method: "POST" }), event);
    expect(logger.error.mock.calls[0][0]).toMatchObject({ auth_reason: "jwk-kid-mismatch", method: "POST" });
  });

  it("logs nothing for an ordinary signed-out visit or a signed-in one", async () => {
    clerk.verdict = { "x-clerk-auth-status": "signed-out", "x-clerk-auth-reason": "session-token-and-uat-missing" };
    await run("https://knotshore.caseykelly.dev/triage");
    clerk.userId = "user_1";
    clerk.verdict = { "x-clerk-auth-status": "signed-in", "x-clerk-auth-reason": "" };
    await run("https://knotshore.caseykelly.dev/triage");
    clerk.verdict = null;
    await run("https://knotshore.caseykelly.dev/triage");
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("logs nothing while triage is off", async () => {
    process.env.TRIAGE_ENABLED = "false";
    clerk.verdict = { "x-clerk-auth-reason": "unexpected-error" };
    await run("https://knotshore.caseykelly.dev/triage");
    expect(logger.error).not.toHaveBeenCalled();
  });
});

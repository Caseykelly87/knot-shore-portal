// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { auth, requestHeaders } = vi.hoisted(() => ({ auth: vi.fn(), requestHeaders: { value: new Headers() } }));
vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.value }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import { checkSession, requireSession, requireSessionToken, requireTriageEnabled } from "@/lib/auth/session";

beforeEach(() => {
  auth.mockReset();
  requestHeaders.value = new Headers();
  vi.stubEnv("TRIAGE_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("requireSessionToken", () => {
  it("returns the session token of a signed-in user", async () => {
    auth.mockResolvedValue({ userId: "user_1", getToken: async () => "tok_1" });
    await expect(requireSessionToken()).resolves.toBe("tok_1");
  });

  it("sends a signed-out request to the sign-in page", async () => {
    auth.mockResolvedValue({ userId: null, getToken: async () => null });
    await expect(requireSessionToken()).rejects.toThrow("REDIRECT /triage/sign-in");
  });

  it("sends a session with no token to the sign-in page", async () => {
    auth.mockResolvedValue({ userId: "user_1", getToken: async () => null });
    await expect(requireSessionToken()).rejects.toThrow("REDIRECT /triage/sign-in");
  });

  it.each([[undefined], [""], ["false"], ["TRUE"], ["1"]])(
    "answers 404 without asking the sign-in provider while TRIAGE_ENABLED is %j",
    async (value) => {
      vi.stubEnv("TRIAGE_ENABLED", value);
      auth.mockResolvedValue({ userId: "user_1", getToken: async () => "tok_1" });
      await expect(requireSessionToken()).rejects.toThrow("NOT_FOUND");
      expect(auth).not.toHaveBeenCalled();
    },
  );
});

describe("requireSession", () => {
  it("returns the token and the user id from the verified session, with no other call", async () => {
    auth.mockResolvedValue({ userId: "user_1", getToken: async () => "tok_1" });
    await expect(requireSession()).resolves.toEqual({ token: "tok_1", userId: "user_1" });
    expect(auth).toHaveBeenCalledTimes(1);
  });

  it("sends a signed-out request to the sign-in page", async () => {
    auth.mockResolvedValue({ userId: null, getToken: async () => null });
    await expect(requireSession()).rejects.toThrow("REDIRECT /triage/sign-in");
  });
});

describe("checkSession", () => {
  it("returns the token without redirecting", async () => {
    auth.mockResolvedValue({ userId: "user_1", getToken: async () => "tok_1" });
    await expect(checkSession()).resolves.toEqual({ ok: true, token: "tok_1", userId: "user_1" });
  });

  it("says why there is no session, from the sign-in check's reason, without redirecting", async () => {
    auth.mockResolvedValue({ userId: null, getToken: async () => null });
    requestHeaders.value = new Headers({ "x-clerk-auth-status": "signed-out", "x-clerk-auth-reason": "unexpected-error" });
    await expect(checkSession()).resolves.toEqual({ ok: false, reason: "signed-out:unexpected-error" });
    requestHeaders.value = new Headers();
    await expect(checkSession()).resolves.toEqual({ ok: false, reason: "signed-out:none" });
    requestHeaders.value = new Headers({ "x-clerk-auth-reason": "eyJhbGciOi.token.value" });
    await expect(checkSession()).resolves.toEqual({ ok: false, reason: "signed-out:unknown" });
  });

  it("names a session that gave no token", async () => {
    auth.mockResolvedValue({ userId: "user_1", getToken: async () => null });
    await expect(checkSession()).resolves.toEqual({ ok: false, reason: "no-token" });
  });

  it("answers 404 while triage is off", async () => {
    vi.stubEnv("TRIAGE_ENABLED", "false");
    await expect(checkSession()).rejects.toThrow("NOT_FOUND");
    expect(auth).not.toHaveBeenCalled();
  });
});

describe("requireTriageEnabled", () => {
  it("passes while triage is on and answers 404 while it is off", () => {
    expect(() => requireTriageEnabled()).not.toThrow();
    vi.stubEnv("TRIAGE_ENABLED", "false");
    expect(() => requireTriageEnabled()).toThrow("NOT_FOUND");
  });
});

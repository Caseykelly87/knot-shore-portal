// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import { requireSessionToken, requireTriageEnabled } from "@/lib/auth/session";

beforeEach(() => {
  auth.mockReset();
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

describe("requireTriageEnabled", () => {
  it("passes while triage is on and answers 404 while it is off", () => {
    expect(() => requireTriageEnabled()).not.toThrow();
    vi.stubEnv("TRIAGE_ENABLED", "false");
    expect(() => requireTriageEnabled()).toThrow("NOT_FOUND");
  });
});

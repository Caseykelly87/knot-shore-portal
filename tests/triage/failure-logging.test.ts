// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { logger } = vi.hoisted(() => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/logger", () => ({ logger }));

import { AUTH_REASON_HEADER, AUTH_STATUS_HEADER, authCode, isConfigurationProblem } from "@/lib/auth/auth-check";
import { errorCode, logActionFailure, reasonCode } from "@/lib/triage-log";
import { TriageApiError } from "@/lib/triage-api";

beforeEach(() => {
  logger.warn.mockReset();
  logger.error.mockReset();
});

describe("the sign-in check's verdict", () => {
  it("names the headers the sign-in library sets", () => {
    expect(AUTH_STATUS_HEADER).toBe("x-clerk-auth-status");
    expect(AUTH_REASON_HEADER).toBe("x-clerk-auth-reason");
  });

  it("treats a wrong key's unexpected-error, and key and address faults, as configuration problems", () => {
    for (const reason of [
      "unexpected-error",
      "secret-key-invalid",
      "jwk-kid-mismatch",
      "jwk-remote-failed-to-load",
      "token-invalid-authorized-parties",
      "token-invalid-issuer",
    ]) {
      expect(isConfigurationProblem(reason)).toBe(true);
    }
  });

  it("treats a visitor's own signed-out reasons as ordinary", () => {
    for (const reason of ["session-token-and-uat-missing", "session-token-expired", "dev-browser-missing", "", null, undefined]) {
      expect(isConfigurationProblem(reason)).toBe(false);
    }
  });

  it("keeps a header value only when it is a short code", () => {
    expect(authCode("unexpected-error")).toBe("unexpected-error");
    expect(authCode(" signed-out ")).toBe("signed-out");
    expect(authCode("")).toBe("none");
    expect(authCode(null)).toBe("none");
    expect(authCode("eyJhbGciOiJSUzI1NiJ9.payload.sig")).toBe("unknown");
    expect(authCode("Invalid JWT, sk_live_abc")).toBe("unknown");
    expect(authCode("x".repeat(65))).toBe("unknown");
  });
});

describe("the failure log line", () => {
  it("writes one warning with the action, the step and the code", () => {
    logActionFailure("acknowledge", "api", "403:forbidden");
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      { event: "triage_action_failed", action: "acknowledge", step: "api", reason: "403:forbidden" },
      "triage acknowledge failed at the api step: 403:forbidden",
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("writes a cleanup failure as an error, since it leaves an account behind", () => {
    logActionFailure("start_demo", "cleanup", "404:clerkapiresponseerror");
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("logs a code only, never free text that could carry a token or an id", () => {
    logActionFailure("start_demo", "session", "Bearer eyJ user_2abc");
    expect(logger.warn.mock.calls[0][0].reason).toBe("unknown");
    expect(reasonCode("signed-out:unexpected-error")).toBe("signed-out:unexpected-error");
  });

  it("turns an error into its status and code or class, never its message", () => {
    expect(errorCode(new TriageApiError(429, "demo_full", "user_1 tok_1", null, 60))).toBe("429:demo_full");
    expect(errorCode(Object.assign(new Error("user_1 gone"), { status: 404, name: "ClerkAPIResponseError" }))).toBe(
      "404:clerkapiresponseerror",
    );
    expect(errorCode(new TypeError("fetch failed for tok_1"))).toBe("typeerror");
    expect(errorCode("a string")).toBe("unknown");
    expect(errorCode(null)).toBe("unknown");
    expect(errorCode({})).toBe("unknown");
  });
});

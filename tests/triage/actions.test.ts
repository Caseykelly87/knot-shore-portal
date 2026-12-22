// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { requireSessionToken, requireTriageEnabled, api, clerk, logger } = vi.hoisted(() => ({
  requireSessionToken: vi.fn(async () => "tok_1"),
  requireTriageEnabled: vi.fn(),
  api: {
    acknowledge: vi.fn(),
    changeStatus: vi.fn(),
    addNote: vi.fn(),
    startDemo: vi.fn(),
    demoCapacity: vi.fn(),
  },
  clerk: { auth: vi.fn(), getUser: vi.fn(), deleteUser: vi.fn() },
  logger: { warn: vi.fn() },
}));
vi.mock("@/lib/auth/session", () => ({ requireSessionToken, requireTriageEnabled }));
vi.mock("@/lib/triage-api", async (original) => ({ ...(await original<typeof import("@/lib/triage-api")>()), ...api }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: clerk.auth,
  clerkClient: async () => ({ users: { getUser: clerk.getUser, deleteUser: clerk.deleteUser } }),
}));
vi.mock("@/lib/logger", () => ({ logger }));

import {
  acknowledgeAction,
  addNoteAction,
  changeStatusAction,
  demoCapacityAction,
  startDemoAction,
} from "@/app/triage/actions";
import { TriageApiError } from "@/lib/triage-api";
import { DEMO_CAPACITY_UNKNOWN_MESSAGE, DEMO_FULL_MESSAGE } from "@/lib/triage-actions";

const DEMO_USER = {
  id: "user_demo",
  username: "demo_0123456789abcdef",
  externalAccounts: [],
  emailAddresses: [],
  phoneNumbers: [],
};
const GITHUB_USER = {
  id: "user_owner",
  username: "demo_0123456789abcdef",
  externalAccounts: [{ provider: "oauth_github" }],
  emailAddresses: [],
  phoneNumbers: [],
};
const DEMO_FULL = "Every demo place is taken right now. Try again in about 2 minutes.";

const KEY = { date: "2026-12-01", storeId: 3, ruleId: "revenue_band" };
const FLAG = { status: "investigating", version: 2 };
const IDLE = { kind: "idle" } as const;
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

beforeEach(() => {
  requireSessionToken.mockReset().mockImplementation(async () => "tok_1");
  requireTriageEnabled.mockReset();
  for (const fn of Object.values(api)) fn.mockReset();
  for (const fn of Object.values(clerk)) fn.mockReset();
  logger.warn.mockReset();
  clerk.auth.mockResolvedValue({ userId: DEMO_USER.id });
  clerk.getUser.mockResolvedValue(DEMO_USER);
  clerk.deleteUser.mockResolvedValue({});
});

describe("acknowledgeAction", () => {
  it("acknowledges with the session token", async () => {
    api.acknowledge.mockResolvedValue({ exception: FLAG });
    expect(await acknowledgeAction(KEY)).toEqual({ kind: "ok", exception: FLAG });
    expect(api.acknowledge).toHaveBeenCalledWith("tok_1", KEY);
  });

  it("refuses a flag address the page could not have bound, without calling the API", async () => {
    expect(await acknowledgeAction({ ...KEY, ruleId: "../x" })).toMatchObject({ kind: "error" });
    expect(await acknowledgeAction(null as never)).toMatchObject({ kind: "error" });
    expect(api.acknowledge).not.toHaveBeenCalled();
    expect(requireSessionToken).not.toHaveBeenCalled();
  });

  it("reports a viewer's 403 plainly", async () => {
    api.acknowledge.mockRejectedValue(new TriageApiError(403, "forbidden", "x"));
    expect(await acknowledgeAction(KEY)).toEqual({ kind: "error", message: expect.stringMatching(/not change them/) });
  });
});

describe("changeStatusAction", () => {
  it("sends the status and the version the form read", async () => {
    api.changeStatus.mockResolvedValue({ exception: { ...FLAG, status: "resolved", version: 3 } });
    const result = await changeStatusAction(KEY, IDLE, form({ status: "resolved", version: "2" }));
    expect(api.changeStatus).toHaveBeenCalledWith("tok_1", KEY, "resolved", 2);
    expect(result).toMatchObject({ kind: "ok", exception: { version: 3 } });
  });

  it("returns the current state on 409 stale", async () => {
    const current = { ...FLAG, status: "not_an_issue", version: 7, updated_by: "user_2" };
    api.changeStatus.mockRejectedValue(new TriageApiError(409, "stale", "changed", current as never));
    expect(await changeStatusAction(KEY, IDLE, form({ status: "resolved", version: "2" }))).toMatchObject({
      kind: "stale",
      current: { version: 7, status: "not_an_issue" },
    });
  });

  it("checks the form before calling the API", async () => {
    expect(await changeStatusAction(KEY, IDLE, form({ status: "closed", version: "2" }))).toEqual({ kind: "error", message: "Choose a status." });
    expect(await changeStatusAction(KEY, IDLE, form({ status: "open", version: "-1" }))).toMatchObject({ kind: "error" });
    expect(await changeStatusAction(KEY, IDLE, form({ status: "open", version: "1.5" }))).toMatchObject({ kind: "error" });
    expect(await changeStatusAction({ ...KEY, date: "x" }, IDLE, form({ status: "open", version: "1" }))).toMatchObject({ kind: "error" });
    expect(api.changeStatus).not.toHaveBeenCalled();
  });
});

describe("addNoteAction", () => {
  it("adds the trimmed note", async () => {
    api.addNote.mockResolvedValue({ note: {}, exception: FLAG });
    expect(await addNoteAction(KEY, IDLE, form({ body: "  checked the till  " }))).toEqual({ kind: "ok", exception: FLAG });
    expect(api.addNote).toHaveBeenCalledWith("tok_1", KEY, "checked the till");
  });

  it("refuses an empty note and one over 1,000 characters", async () => {
    expect(await addNoteAction(KEY, IDLE, form({ body: "   " }))).toEqual({ kind: "error", message: "Write a note first." });
    expect(await addNoteAction(KEY, IDLE, new FormData())).toEqual({ kind: "error", message: "Write a note first." });
    expect(await addNoteAction(KEY, IDLE, form({ body: "x".repeat(1001) }))).toEqual({
      kind: "error",
      message: "A note can be at most 1000 characters.",
    });
    expect(await addNoteAction({ ...KEY, storeId: 0 }, IDLE, form({ body: "x" }))).toMatchObject({ kind: "error" });
    expect(api.addNote).not.toHaveBeenCalled();
  });

  it("accepts exactly 1,000 characters and reports the API's limit", async () => {
    api.addNote.mockRejectedValue(new TriageApiError(409, "limit_reached", "x"));
    expect(await addNoteAction(KEY, IDLE, form({ body: "x".repeat(1000) }))).toEqual({
      kind: "error",
      message: expect.stringMatching(/limit/),
    });
  });
});

describe("startDemoAction", () => {
  it("starts the demo and deletes nothing", async () => {
    api.startDemo.mockResolvedValue({ workspace: {} });
    expect(await startDemoAction({ discardOnFailure: true })).toEqual({ kind: "ok" });
    expect(api.startDemo).toHaveBeenCalledWith("tok_1");
    expect(clerk.deleteUser).not.toHaveBeenCalled();
  });

  it("treats already_member as done and deletes nothing", async () => {
    api.startDemo.mockRejectedValueOnce(new TriageApiError(409, "already_member", "x"));
    expect(await startDemoAction({ discardOnFailure: true })).toEqual({ kind: "ok" });
    expect(clerk.deleteUser).not.toHaveBeenCalled();
  });

  it("deletes the current generated demo account when the demo cannot start and this click made it", async () => {
    api.startDemo.mockRejectedValueOnce(new TriageApiError(429, "demo_full", "x", null, 120));
    expect(await startDemoAction({ discardOnFailure: true })).toEqual({
      kind: "error",
      message: DEMO_FULL,
      accountRemoved: true,
    });
    expect(clerk.getUser).toHaveBeenCalledWith("user_demo");
    expect(clerk.deleteUser).toHaveBeenCalledTimes(1);
    expect(clerk.deleteUser).toHaveBeenCalledWith("user_demo");
  });

  it("deletes for any failure, an unreachable API included", async () => {
    api.startDemo.mockRejectedValueOnce(new TriageApiError(0, "unreachable", "x"));
    expect(await startDemoAction({ discardOnFailure: true })).toMatchObject({ kind: "error", accountRemoved: true });
    expect(clerk.deleteUser).toHaveBeenCalledWith("user_demo");
  });

  it("never deletes when discardOnFailure is false, missing or not a literal true", async () => {
    api.startDemo.mockRejectedValue(new TriageApiError(429, "demo_full", "x", null, 120));
    expect(await startDemoAction({ discardOnFailure: false })).toEqual({
      kind: "error",
      message: DEMO_FULL,
      accountRemoved: false,
    });
    expect(await startDemoAction()).toMatchObject({ kind: "error", accountRemoved: false });
    expect(await startDemoAction({ discardOnFailure: "true" as never })).toMatchObject({ accountRemoved: false });
    expect(clerk.auth).not.toHaveBeenCalled();
    expect(clerk.deleteUser).not.toHaveBeenCalled();
  });

  it("never deletes an account linked to GitHub", async () => {
    clerk.auth.mockResolvedValue({ userId: GITHUB_USER.id });
    clerk.getUser.mockResolvedValue(GITHUB_USER);
    api.startDemo.mockRejectedValueOnce(new TriageApiError(403, "forbidden", "x"));
    expect(await startDemoAction({ discardOnFailure: true })).toEqual({
      kind: "error",
      message: "This account cannot start a demo.",
      accountRemoved: false,
    });
    expect(clerk.deleteUser).not.toHaveBeenCalled();
  });

  it("deletes nothing when the session has no user", async () => {
    clerk.auth.mockResolvedValue({ userId: null });
    api.startDemo.mockRejectedValueOnce(new TriageApiError(429, "demo_full", "x"));
    expect(await startDemoAction({ discardOnFailure: true })).toMatchObject({ accountRemoved: false });
    expect(clerk.getUser).not.toHaveBeenCalled();
    expect(clerk.deleteUser).not.toHaveBeenCalled();
  });

  it("still returns the demo failure when the delete throws, and logs nothing that names the user", async () => {
    clerk.deleteUser.mockRejectedValue(new Error("could not delete user_demo"));
    api.startDemo.mockRejectedValueOnce(new TriageApiError(429, "demo_full", "x", null, 120));
    expect(await startDemoAction({ discardOnFailure: true })).toEqual({
      kind: "error",
      message: DEMO_FULL,
      accountRemoved: false,
    });
    expect(clerk.deleteUser).toHaveBeenCalledWith("user_demo");
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/user_demo|demo_0123456789abcdef/);
  });

  it("reaches neither the API nor the sign-in provider when the session check refuses", async () => {
    requireSessionToken.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(startDemoAction({ discardOnFailure: true })).rejects.toThrow("NOT_FOUND");
    expect(api.startDemo).not.toHaveBeenCalled();
    expect(clerk.auth).not.toHaveBeenCalled();
  });
});

describe("demoCapacityAction", () => {
  it("checks the flag, then reports a free sandbox", async () => {
    api.demoCapacity.mockResolvedValue({ available: true, seats_left: 7 });
    expect(await demoCapacityAction()).toEqual({ kind: "available" });
    expect(requireTriageEnabled).toHaveBeenCalledTimes(1);
    expect(requireSessionToken).not.toHaveBeenCalled();
  });

  it("reports a full demo", async () => {
    api.demoCapacity.mockResolvedValue({ available: false, seats_left: 0 });
    expect(await demoCapacityAction()).toEqual({ kind: "full", message: DEMO_FULL_MESSAGE });
  });

  it("reports cannot tell when the check fails, so the sign-up waits", async () => {
    api.demoCapacity.mockRejectedValueOnce(new TriageApiError(404, "not_found", "off"));
    expect(await demoCapacityAction()).toEqual({ kind: "unknown", message: DEMO_CAPACITY_UNKNOWN_MESSAGE });
    api.demoCapacity.mockRejectedValueOnce(new Error("boom"));
    expect(await demoCapacityAction()).toEqual({ kind: "unknown", message: DEMO_CAPACITY_UNKNOWN_MESSAGE });
  });

  it("answers 404 while triage is off, before calling the API", async () => {
    requireTriageEnabled.mockImplementation(() => {
      throw new Error("NOT_FOUND");
    });
    await expect(demoCapacityAction()).rejects.toThrow("NOT_FOUND");
    expect(api.demoCapacity).not.toHaveBeenCalled();
  });
});

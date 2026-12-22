// @vitest-environment node
import { describe, it, expect, vi } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn(), clerkClient: vi.fn() }));

import { GENERATED_DEMO_USERNAME, isGeneratedDemoAccount } from "@/lib/auth/demo-account";
import { demoUsername } from "@/lib/auth/demo-credentials";

const DEMO = {
  username: "demo_0123456789abcdef",
  externalAccounts: [],
  emailAddresses: [],
  phoneNumbers: [],
};

describe("isGeneratedDemoAccount", () => {
  it("accepts an account the demo button made", () => {
    expect(isGeneratedDemoAccount(DEMO)).toBe(true);
    expect(isGeneratedDemoAccount({ ...DEMO, username: demoUsername() })).toBe(true);
  });

  it("refuses a GitHub user, even with a demo-shaped username", () => {
    expect(isGeneratedDemoAccount({ ...DEMO, externalAccounts: [{ provider: "oauth_github" }] })).toBe(false);
    expect(isGeneratedDemoAccount({ ...DEMO, username: "caseykelly87", externalAccounts: [{ provider: "oauth_github" }] })).toBe(false);
  });

  it("refuses an account with an email address or a phone number", () => {
    expect(isGeneratedDemoAccount({ ...DEMO, emailAddresses: [{ emailAddress: "a@example.test" }] })).toBe(false);
    expect(isGeneratedDemoAccount({ ...DEMO, phoneNumbers: [{ phoneNumber: "+15555550100" }] })).toBe(false);
  });

  it("refuses a username that is not a full match", () => {
    for (const username of [
      "demo_0123456789abcdef\n",
      "\ndemo_0123456789abcdef",
      "demo_0123456789abcdef ",
      "demo_0123456789ABCDEF",
      "demo_0123456789abcde",
      "demo_0123456789abcdef0",
      "xdemo_0123456789abcdef",
      "Demo_0123456789abcdef",
      "demo-0123456789abcdef",
      "demo_0123456789abcdeg",
      "",
    ]) {
      expect(isGeneratedDemoAccount({ ...DEMO, username }), JSON.stringify(username)).toBe(false);
    }
    expect(GENERATED_DEMO_USERNAME.test("demo_0123456789abcdef\n")).toBe(false);
  });

  it("refuses anything missing or not a list", () => {
    expect(isGeneratedDemoAccount(null)).toBe(false);
    expect(isGeneratedDemoAccount(undefined)).toBe(false);
    expect(isGeneratedDemoAccount({ ...DEMO, username: null })).toBe(false);
    expect(isGeneratedDemoAccount({ ...DEMO, externalAccounts: undefined })).toBe(false);
    expect(isGeneratedDemoAccount({ ...DEMO, emailAddresses: null })).toBe(false);
    expect(isGeneratedDemoAccount({ ...DEMO, phoneNumbers: undefined })).toBe(false);
  });
});

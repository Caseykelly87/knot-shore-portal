import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("getApiMode", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns 'offline' when API_MODE is not set", async () => {
    delete process.env.API_MODE;
    const { getApiMode } = await import("@/lib/api-mode");
    expect(getApiMode()).toBe("offline");
  });

  it("returns 'offline' when API_MODE is the literal string 'offline'", async () => {
    process.env.API_MODE = "offline";
    const { getApiMode } = await import("@/lib/api-mode");
    expect(getApiMode()).toBe("offline");
  });

  it("returns 'online' when API_MODE is 'online'", async () => {
    process.env.API_MODE = "online";
    const { getApiMode } = await import("@/lib/api-mode");
    expect(getApiMode()).toBe("online");
  });

  it("falls back to 'offline' for unrecognized values", async () => {
    process.env.API_MODE = "bogus";
    const { getApiMode } = await import("@/lib/api-mode");
    expect(getApiMode()).toBe("offline");
  });
});

describe("getPageRequestTimeoutMs", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("defaults to 15 seconds, enough for the API and its database to start from zero", async () => {
    delete process.env.API_PAGE_TIMEOUT_MS;
    const { getPageRequestTimeoutMs } = await import("@/lib/api-mode");
    expect(getPageRequestTimeoutMs()).toBe(15_000);
  });

  it("takes API_PAGE_TIMEOUT_MS and caps it at the page budget", async () => {
    const { getPageRequestTimeoutMs, PAGE_UPSTREAM_BUDGET_MS } = await import("@/lib/api-mode");
    process.env.API_PAGE_TIMEOUT_MS = "3000";
    expect(getPageRequestTimeoutMs()).toBe(3000);
    process.env.API_PAGE_TIMEOUT_MS = "600000";
    expect(getPageRequestTimeoutMs()).toBe(PAGE_UPSTREAM_BUDGET_MS);
    process.env.API_PAGE_TIMEOUT_MS = "-1";
    expect(getPageRequestTimeoutMs()).toBe(15_000);
  });
});

import { describe, it, expect } from "vitest";
import {
  DEFAULT_TRIAGE_ORIGIN,
  isProductionDeployment,
  isSignInPath,
  isTriageEnabled,
  isTriagePath,
  triageOrigin,
} from "@/lib/auth/config";
import { authorizedParties, gateTriageRequest } from "@/lib/auth/gate";
import { demoPassword, demoUsername } from "@/lib/auth/demo-credentials";

describe("triage settings", () => {
  it("is on only for TRIAGE_ENABLED=true", () => {
    expect(isTriageEnabled({ TRIAGE_ENABLED: "true" })).toBe(true);
    for (const v of [undefined, "", "TRUE", "1", "yes"]) expect(isTriageEnabled({ TRIAGE_ENABLED: v })).toBe(false);
  });

  it("reads the canonical origin from TRIAGE_ORIGIN, defaulting when unset or not a web URL", () => {
    expect(triageOrigin({})).toBe(DEFAULT_TRIAGE_ORIGIN);
    expect(DEFAULT_TRIAGE_ORIGIN).toBe("https://knotshore.caseykelly.dev");
    expect(triageOrigin({ TRIAGE_ORIGIN: "https://a.example.test/some/path" })).toBe("https://a.example.test");
    expect(triageOrigin({ TRIAGE_ORIGIN: "http://localhost:3000" })).toBe("http://localhost:3000");
    expect(triageOrigin({ TRIAGE_ORIGIN: "not a url" })).toBe(DEFAULT_TRIAGE_ORIGIN);
    expect(triageOrigin({ TRIAGE_ORIGIN: "ftp://a.example.test" })).toBe(DEFAULT_TRIAGE_ORIGIN);
  });

  it("knows production by VERCEL_ENV", () => {
    expect(isProductionDeployment({ VERCEL_ENV: "production" })).toBe(true);
    expect(isProductionDeployment({ VERCEL_ENV: "preview" })).toBe(false);
    expect(isProductionDeployment({})).toBe(false);
  });

  it("tells triage and sign-in paths apart from the rest", () => {
    expect(isTriagePath("/triage")).toBe(true);
    expect(isTriagePath("/triage/orphans")).toBe(true);
    expect(isTriagePath("/triage-x")).toBe(false);
    expect(isTriagePath("/exceptions")).toBe(false);
    expect(isSignInPath("/triage/sign-in")).toBe(true);
    expect(isSignInPath("/triage/sign-in/factor-two")).toBe(true);
    expect(isSignInPath("/triage/sign-inx")).toBe(false);
    expect(isSignInPath("/triage")).toBe(false);
  });
});

describe("gateTriageRequest", () => {
  const url = (u: string) => new URL(u);

  it("answers not found while triage is off, on any host", () => {
    expect(gateTriageRequest(url("https://knotshore.caseykelly.dev/triage"), {})).toEqual({ kind: "not_found" });
    expect(gateTriageRequest(url("https://x.vercel.app/triage"), { VERCEL_ENV: "production" })).toEqual({ kind: "not_found" });
  });

  it("redirects production on another host, keeping path and query", () => {
    expect(
      gateTriageRequest(url("https://knot-shore-portal.vercel.app/triage?page=2"), {
        TRIAGE_ENABLED: "true",
        VERCEL_ENV: "production",
      }),
    ).toEqual({ kind: "redirect", location: "https://knotshore.caseykelly.dev/triage?page=2" });
  });

  it("goes on for the canonical host, previews and local work", () => {
    const on = { TRIAGE_ENABLED: "true" };
    expect(gateTriageRequest(url("https://knotshore.caseykelly.dev/triage"), { ...on, VERCEL_ENV: "production" })).toEqual({ kind: "continue" });
    expect(gateTriageRequest(url("https://pr-1.vercel.app/triage"), { ...on, VERCEL_ENV: "preview" })).toEqual({ kind: "continue" });
    expect(gateTriageRequest(url("http://localhost:3000/triage"), on)).toEqual({ kind: "continue" });
  });

  it("accepts tokens for the canonical origin only in production, and also the request's own origin elsewhere", () => {
    expect(authorizedParties(url("https://knotshore.caseykelly.dev/triage"), { VERCEL_ENV: "production" })).toEqual([
      "https://knotshore.caseykelly.dev",
    ]);
    expect(authorizedParties(url("https://pr-1.vercel.app/triage"), { VERCEL_ENV: "production" })).toEqual([
      "https://knotshore.caseykelly.dev",
    ]);
    expect(authorizedParties(url("http://localhost:3000/triage"), {})).toEqual([
      "https://knotshore.caseykelly.dev",
      "http://localhost:3000",
    ]);
    expect(authorizedParties(url("https://knotshore.caseykelly.dev/triage"), {})).toEqual(["https://knotshore.caseykelly.dev"]);
  });
});

describe("demo credentials", () => {
  it("makes a username the sign-in provider accepts and a long random password", () => {
    const name = demoUsername();
    expect(name).toMatch(/^demo_[0-9a-f]{16}$/);
    expect(demoPassword()).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(demoUsername()).not.toBe(name);
  });

  it("draws from the crypto source it is given", () => {
    const zeros = { getRandomValues: <T extends ArrayBufferView>(a: T) => a } as unknown as Crypto;
    expect(demoUsername(zeros)).toBe("demo_0000000000000000");
    expect(demoPassword(zeros)).toBe("A".repeat(32));
  });
});

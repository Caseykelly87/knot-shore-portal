import { describe, it, expect } from "vitest";
import { reviewAudit, type Allowlist, type AuditReport } from "../../scripts/check-audit";
import allowlist from "../../audit-allowlist.json";

function report(...items: Array<[string, string, string]>): AuditReport {
  return {
    advisories: Object.fromEntries(
      items.map(([id, pkg, severity], i) => [String(i), { github_advisory_id: id, module_name: pkg, severity, title: `t${i}` }]),
    ),
  };
}

const LIST: Allowlist = { advisories: [{ id: "GHSA-a", package: "next", severity: "critical", reason: "Windows only" }] };

describe("the dependency audit gate", () => {
  it("passes when every high or critical advisory is listed with a reason", () => {
    expect(reviewAudit(report(["GHSA-a", "next", "critical"], ["GHSA-m", "x", "moderate"]), LIST)).toEqual({ unlisted: [], stale: [] });
  });

  it("fails on a high or critical advisory nobody reviewed", () => {
    const { unlisted } = reviewAudit(report(["GHSA-a", "next", "critical"], ["GHSA-b", "postcss", "high"]), LIST);
    expect(unlisted).toEqual(["high GHSA-b postcss: t1"]);
  });

  it("does not accept an entry without a reason", () => {
    const noReason = { advisories: [{ ...LIST.advisories[0], reason: " " }] };
    expect(reviewAudit(report(["GHSA-a", "next", "critical"]), noReason).unlisted).toHaveLength(1);
  });

  it("fails on an entry the audit no longer reports, so a fixed advisory leaves the list", () => {
    expect(reviewAudit(report(), LIST).stale).toEqual(["GHSA-a next"]);
  });

  it("keeps a reason and a blocking severity on every committed entry", () => {
    for (const a of allowlist.advisories) {
      expect(a.reason.length, a.id).toBeGreaterThan(20);
      expect(["high", "critical"]).toContain(a.severity);
    }
    expect(new Set(allowlist.advisories.map((a) => a.id)).size).toBe(allowlist.advisories.length);
  });
});

import { describe, it, expect } from "vitest";
import {
  NOTE_MAX_LENGTH,
  TRIAGE_STATUSES,
  flagHref,
  hasTriageFilters,
  isTriageStatus,
  parseFlagKey,
  parseTriageQuery,
  statusLabel,
  triageHref,
  triageListApiPath,
} from "@/lib/triage-query";
import { triageErrorMessage } from "@/lib/triage-messages";
import { describeAuditEntry, formatTimestamp } from "@/lib/triage-format";
import {
  DEMO_CAPACITY_UNKNOWN_MESSAGE,
  DEMO_FULL_MESSAGE,
  changeFailure,
  demoCapacityFailure,
  demoCapacityResult,
  demoFailure,
} from "@/lib/triage-actions";
import { TriageApiError } from "@/lib/triage-api";

describe("the triage list query", () => {
  it("parses the public filters plus status, dropping what the API would refuse", () => {
    expect(
      parseTriageQuery({ from: "2026-12-01", to: "2026-11-01", severity: "warning", rule: "revenue_band", store: "3", status: "resolved", page: "2" }),
    ).toEqual({ dateFrom: "2026-12-01", severity: "warning", ruleId: "revenue_band", storeId: 3, status: "resolved", page: 2 });
    expect(parseTriageQuery(new URLSearchParams("status=closed&page=x"))).toEqual({ page: 1 });
    expect(parseTriageQuery({ status: ["open", "resolved"] }).status).toBe("open");
  });

  it("asks the API for one page in a fixed order", () => {
    expect(triageListApiPath({ page: 1 })).toBe("/triage/exceptions?limit=50&offset=0");
    expect(
      triageListApiPath({ page: 3, dateFrom: "2026-12-01", dateTo: "2026-12-05", severity: "info", ruleId: "r", storeId: 2, status: "open" }),
    ).toBe("/triage/exceptions?limit=50&offset=100&start_date=2026-12-01&end_date=2026-12-05&severity=info&rule_id=r&store_id=2&status=open");
  });

  it("writes the view back into the page URL", () => {
    expect(triageHref({ page: 1 })).toBe("/triage");
    expect(triageHref({ page: 1, status: "open" })).toBe("/triage?status=open");
    expect(triageHref({ page: 2, severity: "info", status: "not_an_issue" })).toBe("/triage?severity=info&page=2&status=not_an_issue");
    expect(hasTriageFilters({ page: 4 })).toBe(false);
    expect(hasTriageFilters({ page: 1, status: "open" })).toBe(true);
    expect(hasTriageFilters({ page: 1, storeId: 1 })).toBe(true);
  });

  it("labels every status the API defines", () => {
    expect(TRIAGE_STATUSES.map((s) => s.value)).toEqual(["open", "investigating", "resolved", "not_an_issue"]);
    expect(statusLabel("not_an_issue")).toBe("Not an issue");
    expect(statusLabel("unknown")).toBe("unknown");
    expect(isTriageStatus("resolved")).toBe(true);
    expect(isTriageStatus(null)).toBe(false);
    expect(NOTE_MAX_LENGTH).toBe(1000);
  });
});

describe("a flag's address", () => {
  it("accepts what the API's path accepts", () => {
    expect(parseFlagKey("2026-12-01", "3", "revenue_band")).toEqual({ date: "2026-12-01", storeId: 3, ruleId: "revenue_band" });
    expect(flagHref({ date: "2026-12-01", storeId: 3, ruleId: "revenue_band" })).toBe("/triage/exceptions/2026-12-01/3/revenue_band");
  });

  it.each([
    ["2026-02-30", "3", "r"],
    ["20261201", "3", "r"],
    ["2026-12-01", "0", "r"],
    ["2026-12-01", "-1", "r"],
    ["2026-12-01", "3000000000", "r"],
    ["2026-12-01", "3", "bad-rule"],
    ["2026-12-01", "3", "x".repeat(65)],
    ["2026-12-01", "3", "a%2Fb"],
  ])("refuses %s / %s / %s", (date, store, rule) => {
    expect(parseFlagKey(date, store, rule)).toBeNull();
  });
});

describe("messages", () => {
  it("says each code plainly", () => {
    expect(triageErrorMessage("stale")).toMatch(/someone else changed this flag/i);
    expect(triageErrorMessage("forbidden")).toMatch(/can read flags but not change them/);
    expect(triageErrorMessage("limit_reached")).toMatch(/limit/);
    expect(triageErrorMessage("demo_full")).toBe("Every demo place is taken right now. Try again later.");
    expect(triageErrorMessage("demo_full", 61)).toBe("Every demo place is taken right now. Try again in about 2 minutes.");
    expect(triageErrorMessage("demo_full", 0)).toContain("in about a minute.");
    for (const code of ["not_found", "no_workspace", "already_member", "invalid", "busy", "unauthorized", "unreachable", "error"] as const) {
      expect(triageErrorMessage(code).length).toBeGreaterThan(10);
    }
  });

  it("formats times in Central time, as the rest of the portal does, and describes audit entries", () => {
    expect(formatTimestamp("2026-12-20T14:05:09Z")).toBe("Dec 20, 2026, 8:05 AM CST");
    expect(formatTimestamp("2026-01-02T03:04:00+05:00")).toBe("Jan 1, 2026, 4:04 PM CST");
    // Summer is CDT, and a time just after midnight UTC is still the day before in Chicago.
    expect(formatTimestamp("2026-07-04T00:30:00Z")).toBe("Jul 3, 2026, 7:30 PM CDT");
    expect(formatTimestamp("nope")).toBe("nope");
    const entry = (action: string, old_value: Record<string, unknown> | null = null, new_value: Record<string, unknown> | null = null) => ({ action, old_value, new_value });
    expect(describeAuditEntry(entry("created"))).toBe("Triage record created");
    // The first change to a flag inserts its row, recorded as one created entry:
    // it reads as the change that made it.
    expect(describeAuditEntry(entry("created", null, { status: "open", acknowledged_by: "user_1" }))).toBe("Acknowledged");
    expect(describeAuditEntry(entry("created", null, { status: "investigating", acknowledged_by: null }))).toBe(
      "Status changed from Open to Investigating",
    );
    expect(describeAuditEntry(entry("created", null, { status: "open", acknowledged_by: null }))).toBe("Triage record created");
    expect(describeAuditEntry(entry("acknowledged"))).toBe("Acknowledged");
    expect(describeAuditEntry(entry("status_changed", { status: "open" }, { status: "resolved" }))).toBe("Status changed from Open to Resolved");
    expect(describeAuditEntry(entry("status_changed", null, { status: "investigating" }))).toBe("Status changed to Investigating");
    expect(describeAuditEntry(entry("status_changed"))).toBe("Status changed");
    expect(describeAuditEntry(entry("note_added"))).toBe("Note added");
    expect(describeAuditEntry(entry("other"))).toBe("other");
  });
});

describe("form states from API errors", () => {
  const current = { status: "resolved", version: 5 } as never;

  it("turns a stale answer into the stale state with the current flag", () => {
    expect(changeFailure(new TriageApiError(409, "stale", "x", current))).toEqual({
      kind: "stale",
      current,
      message: triageErrorMessage("stale"),
    });
  });

  it("turns other answers into a plain message", () => {
    expect(changeFailure(new TriageApiError(403, "forbidden", "x"))).toEqual({ kind: "error", message: triageErrorMessage("forbidden") });
    expect(changeFailure(new TriageApiError(409, "stale", "x"))).toEqual({ kind: "error", message: triageErrorMessage("stale") });
    expect(changeFailure(new Error("boom"))).toEqual({ kind: "error", message: triageErrorMessage("error") });
  });

  it("reads the demo's answers", () => {
    expect(demoFailure(new TriageApiError(409, "already_member", "x"))).toEqual({ kind: "ok" });
    expect(demoFailure(new TriageApiError(429, "demo_full", "x", null, 900))).toEqual({
      kind: "error",
      message: "Every demo place is taken right now. Try again in about 15 minutes.",
    });
    expect(demoFailure(new TriageApiError(409, "limit_reached", "x"))).toEqual({ kind: "error", message: triageErrorMessage("limit_reached") });
    expect(demoFailure(new TriageApiError(403, "forbidden", "x"))).toEqual({ kind: "error", message: "This account cannot start a demo." });
    expect(demoFailure("boom")).toEqual({ kind: "error", message: triageErrorMessage("error") });
  });

  it("reads the demo capacity answer, and treats a failed check as cannot tell", () => {
    expect(demoCapacityResult({ available: true, seats_left: 3 })).toEqual({ kind: "available" });
    expect(demoCapacityResult({ available: false, seats_left: 0 })).toEqual({ kind: "full", message: DEMO_FULL_MESSAGE });
    expect(demoCapacityResult({ available: true, seats_left: 0 })).toEqual({ kind: "full", message: DEMO_FULL_MESSAGE });
    expect(demoCapacityResult({ available: false, seats_left: 4 })).toEqual({ kind: "full", message: DEMO_FULL_MESSAGE });
    expect(demoCapacityFailure()).toEqual({ kind: "unknown", message: DEMO_CAPACITY_UNKNOWN_MESSAGE });
  });
});

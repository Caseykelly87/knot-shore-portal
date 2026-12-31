import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const { refresh, path } = vi.hoisted(() => ({ refresh: vi.fn(), path: { value: "/" } }));

import { StatusBadge } from "@/components/triage/StatusBadge";
import { TriageTable } from "@/components/triage/TriageTable";
import { TriageFilters } from "@/components/triage/TriageFilters";
import { TriagePager } from "@/components/triage/TriagePager";
import { AuditTrail, NotesList } from "@/components/triage/TriageHistory";
import { memberTag } from "@/lib/triage-people";
import { WorkspaceLine } from "@/components/triage/WorkspaceLine";
import { TriageProblem } from "@/components/triage/TriageProblem";
import { AcknowledgeForm, NoteForm, StatusForm } from "@/components/triage/TriageForms";
import { TopNav } from "@/components/TopNav";
import type { TriagedException } from "@/lib/triage-api";
import type { ChangeResult } from "@/lib/triage-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }),
  usePathname: () => path.value,
}));

const FLAG: TriagedException = {
  date: "2026-12-01",
  store_id: 3,
  store_name: "Shore Point",
  rule_id: "revenue_band",
  actual_value: 1200,
  expected_low: 2000,
  expected_high: 3000,
  distance_from_band: 800,
  severity_score: 2.1,
  severity_level: "warning",
  status: "investigating",
  acknowledged_by: null,
  acknowledged_at: null,
  updated_by: "user_2",
  updated_at: "2026-12-02T10:00:00Z",
  version: 2,
  note_count: 1,
};

beforeEach(() => refresh.mockClear());

describe("StatusBadge", () => {
  it.each([
    ["open", "Open"],
    ["investigating", "Investigating"],
    ["resolved", "Resolved"],
    ["not_an_issue", "Not an issue"],
  ])("writes %s out as text with its own icon", (status, label) => {
    render(<StatusBadge status={status} />);
    const badge = screen.getByTestId("triage-status");
    expect(badge).toHaveTextContent(label);
    expect(badge.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("TriageTable", () => {
  it("lists each flag with a link, its status, acknowledgement and note count", () => {
    render(<TriageTable items={[FLAG, { ...FLAG, date: "2026-11-30", acknowledged_at: "2026-12-01T00:00:00Z", acknowledged_by: "user_1", note_count: 0, status: "open" }]} />);
    const link = screen.getByRole("link", { name: "Revenue band, Shore Point, Dec 1, 2026" });
    expect(link).toHaveAttribute("href", "/triage/exceptions/2026-12-01/3/revenue_band");
    const ack = screen.getAllByTestId("triage-acknowledged").map((c) => c.textContent);
    expect(ack).toEqual(["Not yet", "Yes"]);
    const counts = Array.from(screen.getByTestId("triage-table").querySelectorAll("tbody td:last-child"), (c) => c.textContent);
    expect(counts).toEqual(["1 note", "0 notes"]);
    expect(screen.getAllByTestId("triage-status").map((b) => b.textContent)).toEqual(["Investigating", "Open"]);
  });

  it("names a store without a name by its id, and says when nothing matches", () => {
    const { rerender } = render(<TriageTable items={[{ ...FLAG, store_name: null }]} />);
    expect(screen.getByRole("link")).toHaveTextContent("Store 3");
    rerender(<TriageTable items={[]} />);
    expect(screen.getByTestId("triage-empty")).toHaveTextContent("No flags match these filters.");
  });
});

describe("TriageFilters", () => {
  it("labels every control and keeps the current view", () => {
    render(<TriageFilters query={{ page: 2, status: "resolved", severity: "critical", storeId: 4, ruleId: "revenue_band", dateFrom: "2026-12-01" }} />);
    expect(screen.getByLabelText("Status")).toHaveValue("resolved");
    expect(screen.getByLabelText("Severity")).toHaveValue("critical");
    expect(screen.getByLabelText("Store")).toHaveValue("4");
    expect(screen.getByLabelText("Rule")).toHaveValue("revenue_band");
    expect(screen.getByLabelText("From")).toHaveValue("2026-12-01");
    expect(screen.getByLabelText("To")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Apply" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/triage");
  });

  it("offers no Clear link without filters", () => {
    render(<TriageFilters query={{ page: 1 }} />);
    expect(screen.queryByRole("link", { name: "Clear" })).toBeNull();
  });
});

describe("TriagePager", () => {
  it("links the next and previous pages with the filters", () => {
    render(<TriagePager query={{ page: 2, status: "open" }} total={120} pageSize={50} shown={50} />);
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/triage?status=open");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/triage?page=3&status=open");
    expect(screen.getByText("Showing 51 to 100 of 120")).toBeInTheDocument();
  });

  it("renders nothing for one page", () => {
    const { container } = render(<TriagePager query={{ page: 1 }} total={10} pageSize={50} shown={10} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("history and workspace", () => {
  it("lists notes and the audit trail, or says there are none", () => {
    const { rerender } = render(
      <>
        <NotesList notes={[{ note_id: 1, author_id: "user_1", body: "Till was short", created_at: "2026-12-02T09:30:00Z" }]} currentUserId="user_1" />
        <AuditTrail entries={[{ audit_id: 1, occurred_at: "2026-12-02T09:00:00Z", actor_id: "user_1", action: "status_changed", old_value: { status: "open" }, new_value: { status: "investigating" } }]} currentUserId="user_1" />
      </>,
    );
    expect(screen.getByTestId("triage-notes")).toHaveTextContent("Till was short");
    expect(screen.getByTestId("triage-notes")).toHaveTextContent("Dec 2, 2026, 3:30 AM CST");
    expect(screen.getByTestId("triage-audit")).toHaveTextContent("Status changed from Open to Investigating");
    rerender(
      <>
        <NotesList notes={[]} currentUserId="user_1" />
        <AuditTrail entries={[]} currentUserId="user_1" />
      </>,
    );
    expect(screen.getByTestId("triage-no-notes")).toBeInTheDocument();
    expect(screen.getByTestId("triage-no-audit")).toBeInTheDocument();
  });

  it("names people by label, never by their user id", () => {
    const other = "user_2Zx9OtherMemberId";
    render(
      <>
        <NotesList
          notes={[
            { note_id: 1, author_id: "user_1", body: "Mine", created_at: "2026-12-02T09:30:00Z" },
            { note_id: 2, author_id: other, body: "Theirs", created_at: "2026-12-02T09:40:00Z" },
          ]}
          currentUserId="user_1"
        />
        <AuditTrail
          entries={[
            { audit_id: 1, occurred_at: "2026-12-02T09:00:00Z", actor_id: "user_1", action: "created", old_value: null, new_value: { status: "open", acknowledged_by: "user_1" } },
            { audit_id: 2, occurred_at: "2026-12-02T09:05:00Z", actor_id: other, action: "status_changed", old_value: { status: "open" }, new_value: { status: "resolved" } },
            { audit_id: 3, occurred_at: "2026-12-02T09:06:00Z", actor_id: "db:knot_shore_owner", action: "note_added", old_value: null, new_value: null },
          ]}
          currentUserId="user_1"
        />
      </>,
    );
    const notes = screen.getByTestId("triage-notes");
    const audit = screen.getByTestId("triage-audit");
    expect(notes).toHaveTextContent(/You, Dec 2/);
    expect(notes).toHaveTextContent(new RegExp(`Member ${memberTag(other)}, Dec 2`));
    const lines = within(audit).getAllByRole("listitem").map((li) => li.textContent);
    expect(lines[0]).toContain("Acknowledged");
    expect(lines[0]).toContain("by you");
    expect(lines[1]).toContain(`by member ${memberTag(other)}`);
    expect(lines[2]).toContain("by database maintenance");
    for (const el of [notes, audit]) {
      expect(el.textContent).not.toContain("user_1");
      expect(el.textContent).not.toContain(other);
      expect(el.textContent).not.toContain("knot_shore_owner");
    }
  });

  it("says which workspace and role", () => {
    const { rerender } = render(
      <WorkspaceLine workspace={{ workspace_id: "w", kind: "demo", role: "analyst", expires_at: "2026-12-21T12:00:00Z" }} />,
    );
    expect(screen.getByTestId("triage-workspace")).toHaveTextContent("demo sandbox that ends Dec 21, 2026, 6:00 AM CST");
    expect(screen.getByTestId("triage-workspace")).toHaveTextContent("As an analyst");
    rerender(<WorkspaceLine workspace={{ workspace_id: "w", kind: "main", role: "viewer", expires_at: null }} />);
    expect(screen.getByTestId("triage-workspace")).toHaveTextContent("main workspace. As a viewer");
  });

  it("shows a problem as an alert", () => {
    render(<TriageProblem message="Busy" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Busy");
  });
});

describe("AcknowledgeForm", () => {
  it("acknowledges and refreshes the page", async () => {
    const action = vi.fn(async (): Promise<ChangeResult> => ({
      kind: "ok",
      exception: { ...FLAG, acknowledged_by: "user_1", acknowledged_at: "2026-12-02T11:00:00Z" },
    }));
    render(<AcknowledgeForm action={action} acknowledgedBy={null} acknowledgedAt={null} canEdit currentUserId="user_1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Acknowledge" })));
    await waitFor(() => expect(screen.getByTestId("triage-acknowledged-by")).toHaveTextContent("Acknowledged by you on"));
    expect(refresh).toHaveBeenCalled();
  });

  it("shows who acknowledged, and no button for a viewer", () => {
    const { rerender } = render(<AcknowledgeForm action={vi.fn()} acknowledgedBy="user_9" acknowledgedAt="2026-12-02T11:00:00Z" canEdit currentUserId="user_1" />);
    expect(screen.getByTestId("triage-acknowledged-by")).toHaveTextContent(`Acknowledged by member ${memberTag("user_9")} on`);
    expect(screen.getByTestId("triage-acknowledged-by")).not.toHaveTextContent("user_9");
    rerender(<AcknowledgeForm action={vi.fn()} acknowledgedBy={null} acknowledgedAt={null} canEdit={false} currentUserId="user_1" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a refusal", async () => {
    render(<AcknowledgeForm action={async () => ({ kind: "error", message: "Not allowed." })} acknowledgedBy={null} acknowledgedAt={null} canEdit currentUserId="user_1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Acknowledge" })));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Not allowed."));
  });
});

describe("StatusForm", () => {
  it("sends the chosen status with the version it read", async () => {
    const action = vi.fn(async (_prev: ChangeResult, form: FormData): Promise<ChangeResult> => ({
      kind: "ok",
      exception: { ...FLAG, status: String(form.get("status")) as TriagedException["status"], version: 3 },
    }));
    render(<StatusForm action={action} status="investigating" version={2} canEdit currentUserId="user_1" />);
    fireEvent.change(screen.getByLabelText("New status"), { target: { value: "resolved" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save status" })));
    await waitFor(() => expect(action).toHaveBeenCalled());
    const form = action.mock.calls[0][1];
    expect(form.get("status")).toBe("resolved");
    expect(form.get("version")).toBe("2");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved."));
    expect(screen.getAllByTestId("triage-status")[0]).toHaveTextContent("Resolved");
  });

  it("shows someone else's change clearly and sends their version next time", async () => {
    const current = { ...FLAG, status: "not_an_issue" as const, version: 7, updated_by: "user_2", updated_at: "2026-12-03T08:15:00Z" };
    const action = vi.fn(async (): Promise<ChangeResult> => ({ kind: "stale", current, message: "Someone else changed this flag after you opened it, so your change was not saved." }));
    render(<StatusForm action={action} status="investigating" version={2} canEdit currentUserId="user_1" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save status" })));
    const stale = await screen.findByTestId("triage-stale");
    expect(stale).toHaveAttribute("role", "alert");
    expect(stale).toHaveTextContent("your change was not saved");
    expect(stale).toHaveTextContent(`It is now Not an issue, set by member ${memberTag("user_2")} on Dec 3, 2026, 2:15 AM CST`);
    expect(within(screen.getByText(/Status now/)).getByTestId("triage-status")).toHaveTextContent("Not an issue");
    expect((document.querySelector('input[name="version"]') as HTMLInputElement).value).toBe("7");
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the status but no controls to a viewer", () => {
    render(<StatusForm action={vi.fn()} status="open" version={0} canEdit={false} currentUserId="user_1" />);
    expect(screen.getByTestId("triage-status")).toHaveTextContent("Open");
    expect(screen.queryByLabelText("New status")).toBeNull();
  });
});

describe("NoteForm", () => {
  it("has a labelled box limited to 1,000 characters with a count", () => {
    render(<NoteForm action={vi.fn()} />);
    const box = screen.getByLabelText("Add a note");
    expect(box).toHaveAttribute("maxLength", "1000");
    expect(box).toBeRequired();
    fireEvent.change(box, { target: { value: "hello" } });
    expect(screen.getByText(/5 of 1000 characters/)).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription(/5 of 1000 characters/);
  });

  it("clears the box once the note is saved and keeps it when refused", async () => {
    const action = vi
      .fn<(p: ChangeResult, f: FormData) => Promise<ChangeResult>>()
      .mockResolvedValueOnce({ kind: "error", message: "This workspace has reached its limit, so the change was not saved." })
      .mockResolvedValueOnce({ kind: "ok", exception: FLAG });
    render(<NoteForm action={action} />);
    const box = screen.getByLabelText("Add a note");
    fireEvent.change(box, { target: { value: "first try" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add note" })));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("reached its limit"));
    expect(box).toHaveValue("first try");
    expect(action.mock.calls[0][1].get("body")).toBe("first try");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add note" })));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Note added."));
    expect(box).toHaveValue("");
  });
});

describe("the site header", () => {
  beforeEach(() => {
    path.value = "/";
  });

  it("shows a plain Sign in link to /triage only when triage is on", () => {
    const { rerender } = render(<TopNav />);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    rerender(<TopNav showSignIn />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/triage");
  });

  it("leaves the sign-in place empty on triage pages, for the triage layout to fill", () => {
    path.value = "/triage/exceptions/2026-12-01/3/revenue_band";
    render(<TopNav showSignIn />);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    const slot = screen.getByTestId("top-nav-account");
    expect(slot.id).toBe("top-nav-account");
    expect(slot).toBeEmptyDOMElement();
  });

  it("keeps the plain link on a public page whose path only starts like triage", () => {
    path.value = "/triagex";
    render(<TopNav showSignIn />);
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByTestId("top-nav-account")).toBeNull();
  });

  it("draws no sign-in place on triage pages while triage is off", () => {
    path.value = "/triage";
    render(<TopNav />);
    expect(screen.queryByTestId("top-nav-account")).toBeNull();
  });
});

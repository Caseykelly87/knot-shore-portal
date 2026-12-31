import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  api: { listExceptions: vi.fn(), getException: vi.fn(), listOrphans: vi.fn() },
}));
vi.mock("@/lib/auth/session", () => ({
  requireSessionToken: async () => "tok_1",
  requireSession: async () => ({ token: "tok_1", userId: "user_1" }),
}));
vi.mock("@/lib/triage-api", async (original) => ({ ...(await original<typeof import("@/lib/triage-api")>()), ...h.api }));
vi.mock("@/app/triage/actions", () => ({
  acknowledgeAction: vi.fn(),
  changeStatusAction: vi.fn(),
  addNoteAction: vi.fn(),
  startDemoAction: vi.fn(),
  demoCapacityAction: vi.fn(),
  reportDemoCleanupFailure: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => <div data-testid="provider">{children}</div>,
  SignIn: (props: { path: string }) => <div data-testid="sign-in" data-path={props.path} />,
  SignOutButton: ({ children }: { children: React.ReactNode }) => children,
  useSignUp: () => ({ signUp: {} }),
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  useClerk: () => ({ signOut: vi.fn(), user: null }),
  useUser: () => ({ user: null }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/triage",
}));

import TriageListPage from "@/app/triage/(workspace)/page";
import TriageFlagPage from "@/app/triage/(workspace)/exceptions/[date]/[store]/[rule]/page";
import TriageOrphansPage from "@/app/triage/(workspace)/orphans/page";
import TriageSignInPage from "@/app/triage/sign-in/[[...sign-in]]/page";
import TriageLayout, * as layoutModule from "@/app/triage/layout";
import WorkspaceLayout from "@/app/triage/(workspace)/layout";
import { TriageApiError } from "@/lib/triage-api";

const WORKSPACE = { workspace_id: "w1", kind: "main" as const, role: "analyst" as const, expires_at: null };
const FLAG = {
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
  status: "open" as const,
  acknowledged_by: null,
  acknowledged_at: null,
  updated_by: null,
  updated_at: null,
  version: 0,
  note_count: 0,
};

let savedEnabled: string | undefined;
beforeEach(() => {
  for (const fn of Object.values(h.api)) fn.mockReset();
  savedEnabled = process.env.TRIAGE_ENABLED;
  process.env.TRIAGE_ENABLED = "true";
});
afterEach(() => {
  if (savedEnabled === undefined) delete process.env.TRIAGE_ENABLED;
  else process.env.TRIAGE_ENABLED = savedEnabled;
});

describe("the triage layout", () => {
  it("renders per request and wraps only the triage pages in the provider", () => {
    expect(layoutModule.dynamic).toBe("force-dynamic");
    render(<TriageLayout>child</TriageLayout>);
    expect(screen.getByTestId("provider")).toHaveTextContent("child");
  });

  it("fills the site header's sign-in place inside the provider", () => {
    const slot = document.createElement("div");
    slot.id = "top-nav-account";
    document.body.appendChild(slot);
    render(<TriageLayout>child</TriageLayout>);
    expect(slot).toHaveTextContent("Sign in");
    slot.remove();
  });

  it("is not found while triage is off", () => {
    delete process.env.TRIAGE_ENABLED;
    expect(() => TriageLayout({ children: null })).toThrow("NEXT_NOT_FOUND");
  });

  it("gives the signed-in pages a menu and a sign-out button", () => {
    render(<WorkspaceLayout>x</WorkspaceLayout>);
    expect(screen.getByRole("link", { name: "Flags" })).toHaveAttribute("href", "/triage");
    expect(screen.getByRole("link", { name: "Orphans" })).toHaveAttribute("href", "/triage/orphans");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});

describe("/triage", () => {
  it("lists the workspace's flags for the view in the URL", async () => {
    h.api.listExceptions.mockResolvedValue({ workspace: WORKSPACE, total: 1, limit: 50, offset: 0, items: [FLAG] });
    render(await TriageListPage({ searchParams: Promise.resolve({ status: "open", page: "1" }) }));
    expect(h.api.listExceptions).toHaveBeenCalledWith("tok_1", { page: 1, status: "open" });
    expect(screen.getByText("1 flags match.")).toBeInTheDocument();
    expect(screen.getByTestId("triage-table")).toBeInTheDocument();
    expect(screen.getByLabelText("Status")).toHaveValue("open");
  });

  it("offers the demo to a signed-in user with no workspace", async () => {
    h.api.listExceptions.mockRejectedValue(new TriageApiError(404, "no_workspace", "x"));
    render(await TriageListPage({}));
    expect(screen.getByTestId("triage-problem")).toHaveTextContent("not part of a workspace");
    expect(screen.getByRole("button", { name: "Try the triage demo" })).toBeInTheDocument();
  });

  it("asks a user whose token the API refused to sign in again", async () => {
    h.api.listExceptions.mockRejectedValue(new TriageApiError(401, "unauthorized", "x"));
    render(await TriageListPage({}));
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/triage/sign-in");
  });

  it("says when the API is busy or failed", async () => {
    h.api.listExceptions.mockRejectedValueOnce(new TriageApiError(503, "busy", "x"));
    render(await TriageListPage({}));
    expect(screen.getByTestId("triage-problem")).toHaveTextContent("busy");
    h.api.listExceptions.mockRejectedValueOnce(new Error("boom"));
    render(await TriageListPage({}));
    expect(screen.getAllByTestId("triage-problem")[1]).toHaveTextContent("did not answer");
  });
});

describe("/triage/exceptions/{date}/{store}/{rule}", () => {
  const params = (date = "2026-12-01", store = "3", rule = "revenue_band") => ({ params: Promise.resolve({ date, store, rule }) });

  it("shows the flag, its forms, notes and history to an analyst", async () => {
    h.api.getException.mockResolvedValue({
      workspace: WORKSPACE,
      exception: { ...FLAG, note_count: 1 },
      notes: [{ note_id: 1, author_id: "user_1", body: "Checked", created_at: "2026-12-02T09:00:00Z" }],
      audit: [{ audit_id: 1, occurred_at: "2026-12-02T09:00:00Z", actor_id: "user_1", action: "note_added", old_value: null, new_value: null }],
    });
    render(await TriageFlagPage(params()));
    expect(h.api.getException).toHaveBeenCalledWith("tok_1", { date: "2026-12-01", storeId: 3, ruleId: "revenue_band" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Revenue band, Shore Point, Dec 1, 2026");
    expect(screen.getByRole("button", { name: "Acknowledge" })).toBeInTheDocument();
    expect(screen.getByLabelText("New status")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a note")).toBeInTheDocument();
    expect(screen.getByTestId("triage-notes")).toHaveTextContent("Checked");
    expect(screen.getByTestId("triage-audit")).toHaveTextContent("Note added");
    // The signed-in user's own note and change read as "you", not as their id.
    expect(screen.getByTestId("triage-notes")).toHaveTextContent("You,");
    expect(screen.getByTestId("triage-audit")).toHaveTextContent("by you");
    expect(document.body.textContent).not.toContain("user_1");
  });

  it("formats what was flagged by the rule's unit, as the sentence above does", async () => {
    // The values from the production flag of Dec 25, 2026 that showed raw numbers.
    h.api.getException.mockResolvedValue({
      workspace: WORKSPACE,
      exception: {
        ...FLAG,
        rule_id: "department_reconciliation",
        actual_value: 110127.87,
        expected_low: 110325.99,
        expected_high: 110325.99,
        distance_from_band: 198.1200000000099,
        severity_score: 1.234567,
      },
      notes: [],
      audit: [],
    });
    render(await TriageFlagPage(params("2026-12-01", "3", "department_reconciliation")));
    const values = screen.getByRole("region", { name: "What was flagged" });
    expect(values).toHaveTextContent("Department sum $110,128 (store total $110,326)");
    const cells = Array.from(values.querySelectorAll("dd")).map((dd) => dd.textContent);
    expect(cells).toEqual(["$110,128", "$110,326", "$198", "1.23"]);
    expect(values.textContent).not.toMatch(/110127|198\.12|0000/);
  });

  it("shows a band with two ends, in percent for a percent rule", async () => {
    h.api.getException.mockResolvedValue({
      workspace: WORKSPACE,
      exception: { ...FLAG, rule_id: "labor_pct_band", actual_value: 0.4123, expected_low: 0.18, expected_high: 0.3, distance_from_band: 0.1123 },
      notes: [],
      audit: [],
    });
    render(await TriageFlagPage(params("2026-12-01", "3", "labor_pct_band")));
    const cells = Array.from(screen.getByRole("region", { name: "What was flagged" }).querySelectorAll("dd")).map((dd) => dd.textContent);
    expect(cells).toEqual(["41.2%", "18.0% to 30.0%", "11.2%", "2.10"]);
  });

  it("shows a viewer the flag without the controls", async () => {
    h.api.getException.mockResolvedValue({ workspace: { ...WORKSPACE, role: "viewer" }, exception: FLAG, notes: [], audit: [] });
    render(await TriageFlagPage(params()));
    expect(screen.queryByRole("button", { name: "Acknowledge" })).toBeNull();
    expect(screen.queryByLabelText("New status")).toBeNull();
    expect(screen.queryByLabelText("Add a note")).toBeNull();
  });

  it("is not found for an address the API would refuse, or a flag it does not have", async () => {
    await expect(TriageFlagPage(params("2026-13-01"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(h.api.getException).not.toHaveBeenCalled();
    h.api.getException.mockRejectedValue(new TriageApiError(404, "not_found", "x"));
    await expect(TriageFlagPage(params())).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("says when the API failed", async () => {
    h.api.getException.mockRejectedValueOnce(new TriageApiError(0, "unreachable", "x"));
    render(await TriageFlagPage(params()));
    expect(screen.getByTestId("triage-problem")).toHaveTextContent("did not answer");
    h.api.getException.mockRejectedValueOnce(new Error("x"));
    render(await TriageFlagPage(params()));
    expect(screen.getAllByTestId("triage-problem")).toHaveLength(2);
  });
});

describe("/triage/orphans", () => {
  it("lists records whose flag is gone", async () => {
    h.api.listOrphans.mockResolvedValue({
      workspace: WORKSPACE,
      items: [{ flag_date: "2026-11-02", store_id: 4, rule_id: "revenue_band", status: "resolved", updated_at: "2026-11-03T10:00:00Z" }],
    });
    render(await TriageOrphansPage());
    expect(screen.getByTestId("triage-orphans")).toHaveTextContent("Nov 2, 2026");
    expect(screen.getByTestId("triage-orphans")).toHaveTextContent("Resolved");
  });

  it("says when there are none, and when the API failed", async () => {
    h.api.listOrphans.mockResolvedValueOnce({ workspace: WORKSPACE, items: [] });
    render(await TriageOrphansPage());
    expect(screen.getByTestId("triage-no-orphans")).toBeInTheDocument();
    h.api.listOrphans.mockRejectedValueOnce(new TriageApiError(403, "forbidden", "x"));
    render(await TriageOrphansPage());
    expect(screen.getByTestId("triage-problem")).toBeInTheDocument();
    h.api.listOrphans.mockRejectedValueOnce(new Error("x"));
    render(await TriageOrphansPage());
    expect(screen.getAllByTestId("triage-problem")).toHaveLength(2);
  });
});

describe("/triage/sign-in", () => {
  it("shows the provider's sign-in on its own path and the demo button", () => {
    render(<TriageSignInPage />);
    expect(screen.getByTestId("sign-in")).toHaveAttribute("data-path", "/triage/sign-in");
    expect(screen.getByRole("button", { name: "Try the triage demo" })).toBeInTheDocument();
  });
});

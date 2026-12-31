import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { axeViolations } from "./axe";

/**
 * The triage pages, rendered with a stubbed API and sign-in provider
 * inside the workspace layout and a main landmark, must have no axe-core
 * violations: the flag list, a flag for an analyst and for a viewer, the
 * orphans page and the sign-in page. Clerk's own sign-in form is stubbed;
 * it is the provider's component and is not checked here.
 */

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
  demoCapacityAction: vi.fn(async () => ({ available: true, seatsLeft: 10 })),
  reportDemoCleanupFailure: vi.fn(),
}));
vi.mock("@clerk/nextjs", () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => children,
  SignIn: () => <div data-testid="sign-in" />,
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
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/triage",
  useSearchParams: () => new URLSearchParams(),
}));

import TriageListPage from "@/app/triage/(workspace)/page";
import TriageFlagPage from "@/app/triage/(workspace)/exceptions/[date]/[store]/[rule]/page";
import TriageOrphansPage from "@/app/triage/(workspace)/orphans/page";
import TriageSignInPage from "@/app/triage/sign-in/[[...sign-in]]/page";
import WorkspaceLayout from "@/app/triage/(workspace)/layout";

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
  status: "investigating" as const,
  acknowledged_by: "user_1",
  acknowledged_at: "2026-12-02T09:00:00Z",
  updated_by: "user_2",
  updated_at: "2026-12-02T10:00:00Z",
  version: 2,
  note_count: 1,
};
const DETAIL = {
  workspace: WORKSPACE,
  exception: FLAG,
  notes: [{ note_id: 1, author_id: "user_2", body: "Checked the till", created_at: "2026-12-02T09:30:00Z" }],
  audit: [
    { audit_id: 1, occurred_at: "2026-12-02T09:00:00Z", actor_id: "user_1", action: "created" as const, old_value: null, new_value: { status: "open", acknowledged_by: "user_1" } },
    { audit_id: 2, occurred_at: "2026-12-02T10:00:00Z", actor_id: "user_2", action: "status_changed" as const, old_value: { status: "open" }, new_value: { status: "investigating" } },
  ],
};

let savedEnabled: string | undefined;
beforeEach(() => {
  savedEnabled = process.env.TRIAGE_ENABLED;
  process.env.TRIAGE_ENABLED = "true";
  h.api.listExceptions.mockResolvedValue({ workspace: WORKSPACE, total: 1, limit: 50, offset: 0, items: [FLAG] });
  h.api.getException.mockResolvedValue(DETAIL);
  h.api.listOrphans.mockResolvedValue({
    workspace: WORKSPACE,
    items: [{ flag_date: "2026-11-02", store_id: 4, rule_id: "revenue_band", status: "resolved", updated_at: "2026-11-03T10:00:00Z" }],
  });
});
afterEach(() => {
  cleanup();
  if (savedEnabled === undefined) delete process.env.TRIAGE_ENABLED;
  else process.env.TRIAGE_ENABLED = savedEnabled;
});

async function check(page: ReactElement, inWorkspace = true) {
  const { container } = render(<main>{inWorkspace ? <WorkspaceLayout>{page}</WorkspaceLayout> : page}</main>);
  return axeViolations(container);
}

const params = { params: Promise.resolve({ date: "2026-12-01", store: "3", rule: "revenue_band" }) };

describe("triage pages have no axe-core violations", () => {
  it("the flag list", async () => {
    expect(await check(await TriageListPage({ searchParams: Promise.resolve({}) }))).toEqual([]);
  });

  it("a flag, for an analyst", async () => {
    expect(await check(await TriageFlagPage(params))).toEqual([]);
  });

  it("a flag, for a viewer", async () => {
    h.api.getException.mockResolvedValue({ ...DETAIL, workspace: { ...WORKSPACE, role: "viewer" as const } });
    expect(await check(await TriageFlagPage(params))).toEqual([]);
  });

  it("the orphans page", async () => {
    expect(await check(await TriageOrphansPage())).toEqual([]);
  });

  it("the sign-in page", async () => {
    expect(await check(<TriageSignInPage />, false)).toEqual([]);
  });
});

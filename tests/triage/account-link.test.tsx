import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  auth: { isLoaded: true, isSignedIn: false } as { isLoaded: boolean; isSignedIn: boolean },
  user: null as { username: string | null } | null,
}));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => h.auth,
  useUser: () => ({ user: h.user }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/triage" }));

import { TriageAccountLink } from "@/app/triage/_components/TriageAccountLink";

let slot: HTMLElement;
beforeEach(() => {
  h.auth = { isLoaded: true, isSignedIn: false };
  h.user = null;
  slot = document.createElement("div");
  slot.id = "top-nav-account";
  document.body.appendChild(slot);
});
afterEach(() => slot.remove());

describe("the header's sign-in state on triage pages", () => {
  it("says who is signed in, in the header's place", () => {
    h.auth = { isLoaded: true, isSignedIn: true };
    h.user = { username: "demo_0123456789abcdef" };
    render(<TriageAccountLink />);
    expect(slot).toHaveTextContent("Signed in as demo_0123456789abcdef");
    expect(screen.getByTestId("triage-signed-in")).toHaveAttribute("href", "/triage");
    expect(slot).not.toHaveTextContent("Sign in");
  });

  it("says signed in without a name when the account has no username", () => {
    h.auth = { isLoaded: true, isSignedIn: true };
    h.user = { username: null };
    render(<TriageAccountLink />);
    expect(slot).toHaveTextContent(/^Signed in$/);
  });

  it("offers the sign-in page while signed out", () => {
    render(<TriageAccountLink />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/triage/sign-in");
  });

  it("shows nothing until the provider has loaded, so it never says Sign in to a signed-in visitor", () => {
    h.auth = { isLoaded: false, isSignedIn: false };
    render(<TriageAccountLink />);
    expect(slot).toBeEmptyDOMElement();
  });

  it("draws nothing where the header has no place for it", () => {
    slot.remove();
    const { container } = render(<TriageAccountLink />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

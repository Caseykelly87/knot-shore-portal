import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => {
  const signUp = {
    status: "missing_requirements" as string,
    password: vi.fn(),
    finalize: vi.fn(),
  };
  return { signUp, signedIn: { value: false }, signOut: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
});
vi.mock("@clerk/nextjs", () => ({
  useSignUp: () => ({ signUp: h.signUp, errors: {}, fetchStatus: "idle" }),
  useAuth: () => ({ isSignedIn: h.signedIn.value }),
  useClerk: () => ({ signOut: h.signOut }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace, refresh: h.refresh }) }));

import { DemoSignUp } from "@/app/triage/_components/DemoSignUp";
import type { DemoCapacityResult, DemoResult } from "@/lib/triage-actions";
import { DEMO_CAPACITY_UNKNOWN_MESSAGE, DEMO_FULL_MESSAGE } from "@/lib/triage-actions";

const available = () => vi.fn(async (): Promise<DemoCapacityResult> => ({ kind: "available" }));

beforeEach(() => {
  h.signUp.status = "missing_requirements";
  h.signUp.password.mockReset().mockImplementation(async () => {
    h.signUp.status = "complete";
    return { error: null };
  });
  h.signUp.finalize.mockReset().mockResolvedValue({ error: null });
  h.signedIn.value = false;
  h.signOut.mockReset().mockResolvedValue(undefined);
  h.replace.mockReset();
  h.refresh.mockReset();
});

async function press() {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try the triage demo" })));
}

describe("the demo button", () => {
  it("checks capacity, signs up with a generated username and password, starts the demo on the server and opens /triage", async () => {
    const startDemo = vi.fn(async (): Promise<DemoResult> => ({ kind: "ok" }));
    const checkCapacity = available();
    render(<DemoSignUp startDemo={startDemo} checkCapacity={checkCapacity} />);
    expect(document.getElementById("clerk-captcha")).not.toBeNull();
    await press();
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/triage"));
    expect(checkCapacity).toHaveBeenCalledTimes(1);
    expect(checkCapacity.mock.invocationCallOrder[0]).toBeLessThan(h.signUp.password.mock.invocationCallOrder[0]);
    const [{ username, password }] = h.signUp.password.mock.calls[0];
    expect(username).toMatch(/^demo_[0-9a-f]{16}$/);
    expect(password).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(h.signUp.finalize).toHaveBeenCalled();
    expect(startDemo).toHaveBeenCalledTimes(1);
    expect(startDemo).toHaveBeenCalledWith({ discardOnFailure: true });
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("skips the capacity check and the sign-up for a visitor already signed in, and never asks to delete", async () => {
    h.signedIn.value = true;
    const startDemo = vi.fn(async (): Promise<DemoResult> => ({ kind: "ok" }));
    const checkCapacity = available();
    render(<DemoSignUp startDemo={startDemo} checkCapacity={checkCapacity} />);
    await press();
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/triage"));
    expect(checkCapacity).not.toHaveBeenCalled();
    expect(h.signUp.password).not.toHaveBeenCalled();
    expect(startDemo).toHaveBeenCalledWith({ discardOnFailure: false });
  });

  it("says every sandbox is in use and does not sign up when no seat is free", async () => {
    const startDemo = vi.fn();
    render(
      <DemoSignUp startDemo={startDemo} checkCapacity={async () => ({ kind: "full", message: DEMO_FULL_MESSAGE })} />,
    );
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent("All demo sandboxes are in use"));
    expect(h.signUp.password).not.toHaveBeenCalled();
    expect(startDemo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Try the triage demo" })).toBeEnabled();
  });

  it("does not sign up when the capacity check cannot tell", async () => {
    const startDemo = vi.fn();
    render(
      <DemoSignUp
        startDemo={startDemo}
        checkCapacity={async () => ({ kind: "unknown", message: DEMO_CAPACITY_UNKNOWN_MESSAGE })}
      />,
    );
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent("Try again later"));
    expect(h.signUp.password).not.toHaveBeenCalled();
    expect(startDemo).not.toHaveBeenCalled();
  });

  it("signs out when the server removed the account after the demo failed, then shows why", async () => {
    const message = "Every demo place is taken right now. Try again in about 5 minutes.";
    render(
      <DemoSignUp
        startDemo={async () => ({ kind: "error", message, accountRemoved: true })}
        checkCapacity={available()}
      />,
    );
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent(message));
    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(h.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Try the triage demo" })).toBeEnabled();
  });

  it("does not sign out when the account was not removed", async () => {
    const message = "Every demo place is taken right now. Try again in about 5 minutes.";
    render(
      <DemoSignUp
        startDemo={async () => ({ kind: "error", message, accountRemoved: false })}
        checkCapacity={available()}
      />,
    );
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent(message));
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("still shows the failure when signing out fails", async () => {
    h.signOut.mockRejectedValue(new Error("session gone"));
    render(
      <DemoSignUp
        startDemo={async () => ({ kind: "error", message: "The database is busy. Try again in a moment.", accountRemoved: true })}
        checkCapacity={available()}
      />,
    );
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent("The database is busy"));
  });

  it("stops when the sign-up is refused or needs another step, without starting a demo", async () => {
    const startDemo = vi.fn();
    h.signUp.password.mockResolvedValueOnce({ error: { message: "bot" } });
    render(<DemoSignUp startDemo={startDemo} checkCapacity={available()} />);
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent("did not go through"));
    h.signUp.password.mockResolvedValueOnce({ error: null });
    await press();
    await waitFor(() => expect(h.signUp.password).toHaveBeenCalledTimes(2));
    h.signUp.finalize.mockResolvedValueOnce({ error: { message: "x" } });
    await press();
    await waitFor(() => expect(h.signUp.finalize).toHaveBeenCalledTimes(1));
    expect(startDemo).not.toHaveBeenCalled();
  });

  it("reports a failure it did not expect", async () => {
    render(
      <DemoSignUp
        startDemo={async () => {
          throw new Error("network");
        }}
        checkCapacity={available()}
      />,
    );
    await press();
    await waitFor(() => expect(screen.getByTestId("triage-demo-status")).toHaveTextContent("Something went wrong"));
  });
});

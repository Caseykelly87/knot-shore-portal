import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

type FakeUser = { username: string | null; delete: ReturnType<typeof vi.fn> };

const h = vi.hoisted(() => {
  const signUp = {
    status: "missing_requirements" as string,
    password: vi.fn(),
    finalize: vi.fn(),
  };
  return {
    signUp,
    signedIn: { value: false },
    user: { value: null as FakeUser | null },
    signOut: vi.fn(),
    openPage: vi.fn(),
  };
});
vi.mock("@clerk/nextjs", () => ({
  useSignUp: () => ({ signUp: h.signUp, errors: {}, fetchStatus: "idle" }),
  useAuth: () => ({ isSignedIn: h.signedIn.value }),
  // The provider's object is live: its user is whoever is signed in now, as on the real one.
  useClerk: () => ({
    signOut: h.signOut,
    get user() {
      return h.user.value;
    },
  }),
}));
vi.mock("@/lib/browser-navigation", () => ({ openPage: h.openPage }));

import {
  DemoSignUp,
  DEMO_CHECK_MESSAGE,
  DEMO_SLOW_MESSAGE,
  DEMO_STALLED_MESSAGE,
  GIVE_UP_MS,
  SLOW_MS,
} from "@/app/triage/_components/DemoSignUp";
import type { DemoCapacityResult, DemoResult } from "@/lib/triage-actions";
import { DEMO_CAPACITY_UNKNOWN_MESSAGE, DEMO_FULL_MESSAGE, DEMO_SESSION_LOST_MESSAGE } from "@/lib/triage-actions";

const available = () => vi.fn(async (): Promise<DemoCapacityResult> => ({ kind: "available" }));
const DEMO_FULL = "Every demo place is taken right now. Try again in about 5 minutes.";

let report: ReturnType<typeof vi.fn>;
let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  h.signUp.status = "missing_requirements";
  h.user.value = null;
  // The sign-up signs the new account in, as the provider does: the session's user has the generated username.
  h.signUp.password.mockReset().mockImplementation(async ({ username }: { username: string }) => {
    h.signUp.status = "complete";
    h.user.value = { username, delete: vi.fn().mockResolvedValue(undefined) };
    return { error: null };
  });
  h.signUp.finalize.mockReset().mockResolvedValue({ error: null });
  h.signedIn.value = false;
  h.signOut.mockReset().mockResolvedValue(undefined);
  h.openPage.mockReset();
  report = vi.fn().mockResolvedValue(undefined);
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

function show(startDemo: (o: { discardOnFailure: boolean }) => Promise<DemoResult>, checkCapacity = available()) {
  render(<DemoSignUp startDemo={startDemo} checkCapacity={checkCapacity} reportCleanupFailure={report} />);
}

async function press() {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try the triage demo" })));
}

const status = () => screen.getByTestId("triage-demo-status");

describe("the demo button", () => {
  it("checks capacity, signs up with a generated username and password, starts the demo and opens /triage with a full page load", async () => {
    const startDemo = vi.fn(async (): Promise<DemoResult> => ({ kind: "ok" }));
    const checkCapacity = available();
    show(startDemo, checkCapacity);
    expect(document.getElementById("clerk-captcha")).not.toBeNull();
    await press();
    await waitFor(() => expect(h.openPage).toHaveBeenCalledWith("/triage"));
    expect(h.openPage).toHaveBeenCalledTimes(1);
    expect(checkCapacity).toHaveBeenCalledTimes(1);
    expect(checkCapacity.mock.invocationCallOrder[0]).toBeLessThan(h.signUp.password.mock.invocationCallOrder[0]);
    const [{ username, password }] = h.signUp.password.mock.calls[0];
    expect(username).toMatch(/^demo_[0-9a-f]{16}$/);
    expect(password).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(h.signUp.finalize).toHaveBeenCalled();
    expect(startDemo).toHaveBeenCalledTimes(1);
    expect(startDemo).toHaveBeenCalledWith({ discardOnFailure: true });
    expect(h.signOut).not.toHaveBeenCalled();
    expect(h.user.value?.delete).not.toHaveBeenCalled();
  });

  it("keeps showing that the demo is starting while the new page loads", async () => {
    show(async () => ({ kind: "ok" }));
    await press();
    await waitFor(() => expect(h.openPage).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Starting the demo" })).toBeDisabled();
    expect(status()).toHaveTextContent("Starting the demo.");
  });

  it("skips the capacity check and the sign-up for a visitor already signed in, and never deletes", async () => {
    h.signedIn.value = true;
    h.user.value = { username: "casey", delete: vi.fn() };
    const startDemo = vi.fn(async (): Promise<DemoResult> => ({ kind: "error", message: DEMO_FULL, accountRemoved: false }));
    const checkCapacity = available();
    show(startDemo, checkCapacity);
    await press();
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_FULL));
    expect(checkCapacity).not.toHaveBeenCalled();
    expect(h.signUp.password).not.toHaveBeenCalled();
    expect(startDemo).toHaveBeenCalledWith({ discardOnFailure: false });
    expect(h.user.value.delete).not.toHaveBeenCalled();
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("opens /triage for a visitor already signed in once the demo starts", async () => {
    h.signedIn.value = true;
    show(async () => ({ kind: "ok" }));
    await press();
    await waitFor(() => expect(h.openPage).toHaveBeenCalledWith("/triage"));
  });

  it("says every sandbox is in use and does not sign up when no seat is free", async () => {
    const startDemo = vi.fn();
    show(startDemo, vi.fn(async (): Promise<DemoCapacityResult> => ({ kind: "full", message: DEMO_FULL_MESSAGE })));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("All demo sandboxes are in use"));
    expect(h.signUp.password).not.toHaveBeenCalled();
    expect(startDemo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Try the triage demo" })).toBeEnabled();
  });

  it("does not sign up when the capacity check cannot tell", async () => {
    const startDemo = vi.fn();
    show(startDemo, vi.fn(async (): Promise<DemoCapacityResult> => ({ kind: "unknown", message: DEMO_CAPACITY_UNKNOWN_MESSAGE })));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("Try again later"));
    expect(h.signUp.password).not.toHaveBeenCalled();
    expect(startDemo).not.toHaveBeenCalled();
  });

  it("signs out without deleting again when the server removed the account, then shows why", async () => {
    show(async () => ({ kind: "error", message: DEMO_FULL, accountRemoved: true }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_FULL));
    expect(h.user.value?.delete).not.toHaveBeenCalled();
    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(h.openPage).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Try the triage demo" })).toBeEnabled();
  });

  it("deletes the account its click made when the server did not, then signs out", async () => {
    show(async () => ({ kind: "error", message: DEMO_FULL, accountRemoved: false }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_FULL));
    expect(h.user.value?.delete).toHaveBeenCalledTimes(1);
    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
  });

  it("deletes the account when the server could not confirm the new session (the Dec 2026 outage)", async () => {
    show(async () => ({ kind: "error", message: DEMO_SESSION_LOST_MESSAGE, accountRemoved: false }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("could not confirm the new sign-in"));
    expect(h.user.value?.delete).toHaveBeenCalledTimes(1);
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });

  it("deletes the account when the server action throws, and logs the error to the console", async () => {
    const boom = new Error("network");
    show(async () => {
      throw boom;
    });
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("Something went wrong starting the demo"));
    expect(h.user.value?.delete).toHaveBeenCalledTimes(1);
    expect(h.signOut).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith("[triage demo] starting the demo failed", boom);
  });

  it("logs and reports a delete that fails, and still shows why the demo did not start", async () => {
    h.signUp.password.mockImplementationOnce(async ({ username }: { username: string }) => {
      h.signUp.status = "complete";
      h.user.value = { username, delete: vi.fn().mockRejectedValue(new Error("forbidden")) };
      return { error: null };
    });
    show(async () => ({ kind: "error", message: DEMO_FULL, accountRemoved: false }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_FULL));
    expect(report).toHaveBeenCalledWith("delete_failed");
    expect(consoleError.mock.calls.some((c) => String(c[0]).includes("could not be removed"))).toBe(true);
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });

  it("never deletes a signed-in account that is not the one its click made", async () => {
    h.signUp.password.mockImplementationOnce(async () => {
      h.signUp.status = "complete";
      h.user.value = { username: "casey", delete: vi.fn() };
      return { error: null };
    });
    show(async () => ({ kind: "error", message: DEMO_FULL, accountRemoved: false }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_FULL));
    expect(h.user.value?.delete).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith("other_user");
  });

  it("reports when no session user can be found to delete", async () => {
    h.signUp.password.mockImplementationOnce(async () => {
      h.signUp.status = "complete";
      h.user.value = null;
      return { error: null };
    });
    show(async () => ({ kind: "error", message: DEMO_FULL, accountRemoved: false }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_FULL));
    expect(report).toHaveBeenCalledWith("no_user");
  });

  it("still shows the failure when the report and the sign-out fail too", async () => {
    report.mockRejectedValue(new Error("offline"));
    h.signOut.mockRejectedValue(new Error("session gone"));
    h.signUp.password.mockImplementationOnce(async ({ username }: { username: string }) => {
      h.signUp.status = "complete";
      h.user.value = { username, delete: vi.fn().mockRejectedValue(new Error("x")) };
      return { error: null };
    });
    show(async () => ({ kind: "error", message: "The database is busy. Try again in a moment.", accountRemoved: false }));
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("The database is busy"));
  });

  it("stops when the sign-up is refused or needs another step, without starting a demo, and logs the refusal", async () => {
    const startDemo = vi.fn();
    h.signUp.password.mockResolvedValueOnce({ error: { message: "bot" } });
    show(startDemo);
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("did not go through"));
    expect(consoleError).toHaveBeenCalledWith("[triage demo] the sign-up was refused", { message: "bot" });
    h.signUp.password.mockResolvedValueOnce({ error: null });
    await press();
    await waitFor(() => expect(h.signUp.password).toHaveBeenCalledTimes(2));
    h.signUp.finalize.mockResolvedValueOnce({ error: { message: "x" } });
    await press();
    await waitFor(() => expect(h.signUp.finalize).toHaveBeenCalledTimes(1));
    expect(startDemo).not.toHaveBeenCalled();
  });

  it("logs a sign-up that throws and shows the plain message", async () => {
    const boom = new Error("captcha script blocked");
    h.signUp.password.mockRejectedValueOnce(boom);
    const startDemo = vi.fn();
    show(startDemo);
    await press();
    await waitFor(() => expect(status()).toHaveTextContent("Something went wrong starting the demo"));
    expect(consoleError).toHaveBeenCalledWith("[triage demo] the sign-up failed", boom);
    expect(startDemo).not.toHaveBeenCalled();
  });
});

describe("DemoSignUp while the sign-up has not finished", () => {
  // A sign-up the bot protection holds: the provider's call does not answer.
  function holdSignUp() {
    let finish: (v: { error: null }) => void = () => {};
    h.signUp.password.mockImplementationOnce(
      () => new Promise((resolve) => {
        finish = resolve;
      }),
    );
    return () => finish({ error: null });
  }

  afterEach(() => vi.useRealTimers());

  it("says at once when a check appears and asks the visitor to complete it", async () => {
    holdSignUp();
    show(vi.fn());
    await press();
    expect(status()).toHaveTextContent("Starting the demo.");
    await act(async () => {
      const frame = document.createElement("iframe");
      frame.title = "check";
      document.getElementById("clerk-captcha")!.appendChild(frame);
    });
    await waitFor(() => expect(status()).toHaveTextContent(DEMO_CHECK_MESSAGE));
    expect(screen.getByRole("button", { name: "Complete the check below" })).toBeDisabled();
  });

  it("says the sign-up is slow after a few seconds, then that it did not finish, and offers a reload", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    holdSignUp();
    show(vi.fn());
    await press();
    await act(async () => {
      vi.advanceTimersByTime(SLOW_MS);
    });
    expect(status()).toHaveTextContent(DEMO_SLOW_MESSAGE);
    expect(status()).not.toHaveTextContent("Starting the demo.");
    await act(async () => {
      vi.advanceTimersByTime(GIVE_UP_MS - SLOW_MS);
    });
    expect(status()).toHaveTextContent(DEMO_STALLED_MESSAGE);
    const reload = screen.getByRole("button", { name: "Reload and try again" });
    expect(reload).toBeEnabled();
    await act(async () => fireEvent.click(reload));
    expect(h.openPage).toHaveBeenCalledWith(window.location.pathname);
  });

  it("does not stop a visitor who is still working on a check", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    holdSignUp();
    show(vi.fn());
    await press();
    await act(async () => {
      document.getElementById("clerk-captcha")!.appendChild(document.createElement("div"));
    });
    await act(async () => {
      vi.advanceTimersByTime(GIVE_UP_MS);
    });
    expect(status()).toHaveTextContent(DEMO_CHECK_MESSAGE);
  });

  it("goes on as usual once the held sign-up finishes", async () => {
    const finish = holdSignUp();
    h.signUp.status = "complete";
    const startDemo = vi.fn(async (): Promise<DemoResult> => ({ kind: "ok" }));
    show(startDemo);
    await press();
    await act(async () => finish());
    await waitFor(() => expect(h.openPage).toHaveBeenCalledWith("/triage"));
    expect(status()).toHaveTextContent("Starting the demo.");
  });
});

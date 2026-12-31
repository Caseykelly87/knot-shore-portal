"use client";

/**
 * "Try the triage demo": first asks the portal server whether a demo
 * sandbox is free (GET /triage/demo/capacity), and stops with a plain
 * message when none is or the check fails, so no account is made for a
 * demo that cannot start. Then signs the visitor up with a generated
 * username and password through the sign-in provider's own sign-up flow
 * in the browser, so its bot protection runs (the element with id
 * clerk-captcha is where its check appears), has the portal server start
 * the demo workspace (POST /triage/demo) and opens /triage with a full
 * page load.
 *
 * Why a full page load: right after the sign-up the provider refreshes
 * the page's server data on its own, and the sign-in form on this page
 * may navigate too. A client-side route change racing those left the
 * browser on this page with "Starting the demo" in production (Dec 2026).
 * A page load sends the new session cookie with a plain document request
 * and nothing can cancel it.
 *
 * When the demo cannot start after this click made the account, the
 * account is removed: by the server when it can (accountRemoved), and
 * otherwise by the browser, which deletes the account it just made, only
 * when the signed-in user still has the username this click generated.
 * A removal that fails is logged on the server (reportCleanupFailure)
 * and in the console. A visitor who is already signed in skips the
 * capacity check and the sign-up, and their account is never deleted.
 * Every unexpected error is logged to the console before the plain
 * message is shown.
 *
 * While the sign-up runs, the page never just waits on "Starting the
 * demo". When the provider's bot protection shows a check (it draws into
 * the clerk-captcha element), the status says so at once and asks the
 * visitor to complete it. When the sign-up has not finished after
 * SLOW_MS with no check showing, the status says so and what to do; after
 * GIVE_UP_MS it says the sign-up did not finish and the button reloads
 * the page. Found when an automated browser's sign-up was challenged and
 * the page stayed on "Starting the demo" (Dec 2026).
 */

import { useEffect, useState } from "react";
import { useAuth, useClerk, useSignUp } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { demoPassword, demoUsername } from "@/lib/auth/demo-credentials";
import { TRIAGE_PATH } from "@/lib/auth/config";
import { openPage } from "@/lib/browser-navigation";
import type { DemoCapacityResult, DemoResult } from "@/lib/triage-actions";

type State = { kind: "idle" } | { kind: "working" } | { kind: "error"; message: string };

const SIGN_UP_REFUSED =
  "The demo sign-up did not go through. If a check appeared, complete it and try again; otherwise try again later.";
export const DEMO_UNEXPECTED_MESSAGE = "Something went wrong starting the demo. Try again later.";
export const DEMO_CHECK_MESSAGE =
  "A check appeared below. Complete it to start the demo. It is there to stop automated sign-ups.";
export const DEMO_SLOW_MESSAGE =
  "The sign-up is taking longer than it should. If a check appears below, complete it. If nothing changes, reload the page and try again.";
export const DEMO_STALLED_MESSAGE =
  "The demo sign-up did not finish. Reload the page and try again. If it stops here again, try again later.";

/** Where the sign-in provider draws its bot protection check. */
const CAPTCHA_ID = "clerk-captcha";
/** How long the sign-up may take with no check showing before the page says so. */
export const SLOW_MS = 8_000;
/** How long the sign-up may take, with no check showing, before the page stops waiting on it. */
export const GIVE_UP_MS = 60_000;

/** What the page tells the visitor while the sign-up has not finished. */
type Notice = "none" | "check" | "slow" | "stalled";

export type CleanupProblem = "delete_failed" | "no_user" | "other_user";

type Props = {
  startDemo: (options: { discardOnFailure: boolean }) => Promise<DemoResult>;
  checkCapacity: () => Promise<DemoCapacityResult>;
  reportCleanupFailure: (problem: CleanupProblem) => Promise<void>;
};

const LOG_PREFIX = "[triage demo]";

export function DemoSignUp({ startDemo, checkCapacity, reportCleanupFailure }: Props) {
  const { signUp } = useSignUp();
  const { isSignedIn } = useAuth();
  const clerk = useClerk();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [signingUp, setSigningUp] = useState(false);
  const [notice, setNotice] = useState<Notice>("none");

  // While the sign-up runs: watch for the provider's check, and say so
  // when the sign-up is slow or has stopped.
  useEffect(() => {
    if (!signingUp) return;
    const box = document.getElementById(CAPTCHA_ID);
    const checkShown = () => Boolean(box && box.childElementCount > 0);
    const seeCheck = () => {
      if (checkShown()) setNotice((n) => (n === "stalled" ? n : "check"));
    };
    const observer = box ? new MutationObserver(seeCheck) : null;
    if (box) observer?.observe(box, { childList: true, subtree: true });
    seeCheck();
    const slow = setTimeout(() => setNotice((n) => (n === "none" ? "slow" : n)), SLOW_MS);
    // A visitor still working on a check is not stopped.
    const giveUp = setTimeout(() => setNotice(checkShown() ? "check" : "stalled"), GIVE_UP_MS);
    return () => {
      observer?.disconnect();
      clearTimeout(slow);
      clearTimeout(giveUp);
    };
  }, [signingUp]);

  function endSignUp() {
    setSigningUp(false);
    setNotice("none");
  }

  async function report(problem: CleanupProblem) {
    try {
      await reportCleanupFailure(problem);
    } catch (err) {
      console.error(`${LOG_PREFIX} could not report the cleanup failure`, err);
    }
  }

  /** Removes the account this click made, when the server did not, then signs out of it. */
  async function removeMadeAccount(username: string, removedByServer: boolean) {
    if (!removedByServer) {
      const user = clerk.user;
      if (!user) {
        console.error(`${LOG_PREFIX} the demo account made by this click could not be found to remove it`);
        await report("no_user");
      } else if (user.username !== username) {
        console.error(`${LOG_PREFIX} the signed-in account is not the one this click made; it was not removed`);
        await report("other_user");
      } else {
        try {
          await user.delete();
        } catch (err) {
          console.error(`${LOG_PREFIX} the demo account made by this click could not be removed`, err);
          await report("delete_failed");
        }
      }
    }
    try {
      // A callback in place of a redirect, so this page stays and shows why.
      await clerk.signOut(() => undefined);
    } catch {
      // The account may already be gone; its session ends with it.
    }
  }

  async function run() {
    setState({ kind: "working" });
    setSigningUp(true);
    // The username this click made, when it made the account; only then may a failed demo remove it.
    let madeUsername: string | null = null;
    try {
      if (!isSignedIn) {
        const capacity = await checkCapacity();
        if (capacity.kind !== "available") {
          endSignUp();
          setState({ kind: "error", message: capacity.message });
          return;
        }
        const username = demoUsername();
        const created = await signUp.password({ username, password: demoPassword() });
        if (created.error || signUp.status !== "complete") {
          if (created.error) console.error(`${LOG_PREFIX} the sign-up was refused`, created.error);
          endSignUp();
          setState({ kind: "error", message: SIGN_UP_REFUSED });
          return;
        }
        const finished = await signUp.finalize();
        if (finished.error) {
          console.error(`${LOG_PREFIX} the sign-up could not be finished`, finished.error);
          endSignUp();
          setState({ kind: "error", message: SIGN_UP_REFUSED });
          return;
        }
        madeUsername = username;
      }
    } catch (err) {
      console.error(`${LOG_PREFIX} the sign-up failed`, err);
      endSignUp();
      setState({ kind: "error", message: DEMO_UNEXPECTED_MESSAGE });
      return;
    }
    endSignUp();

    let result: DemoResult;
    try {
      result = await startDemo({ discardOnFailure: madeUsername !== null });
    } catch (err) {
      console.error(`${LOG_PREFIX} starting the demo failed`, err);
      result = { kind: "error", message: DEMO_UNEXPECTED_MESSAGE, accountRemoved: false };
    }
    if (result.kind === "ok") {
      // Stays "working" until the new page replaces this one.
      openPage(TRIAGE_PATH);
      return;
    }
    console.error(`${LOG_PREFIX} the demo did not start: ${result.message}`);
    if (madeUsername !== null) await removeMadeAccount(madeUsername, result.accountRemoved === true);
    setState({ kind: "error", message: result.message });
  }

  const working = state.kind === "working";
  const stalled = working && notice === "stalled";
  let statusText = "";
  if (state.kind === "error") statusText = state.message;
  else if (stalled) statusText = DEMO_STALLED_MESSAGE;
  else if (working && notice === "check") statusText = DEMO_CHECK_MESSAGE;
  else if (working && notice === "slow") statusText = DEMO_SLOW_MESSAGE;
  else if (working) statusText = "Starting the demo.";
  let buttonText = "Try the triage demo";
  if (stalled) buttonText = "Reload and try again";
  else if (working && notice === "check") buttonText = "Complete the check below";
  else if (working) buttonText = "Starting the demo";

  return (
    <section aria-labelledby="triage-demo-heading" className="space-y-3 rounded-lg border border-border bg-card p-5">
      <h2 id="triage-demo-heading" className="text-lg font-semibold">
        Try the triage demo
      </h2>
      <p className="text-sm text-muted-foreground">
        No account needed. The demo gives you a private sandbox for 24 hours, seeded with recent flags, where you can
        acknowledge flags, change their status and add notes. Nothing you do there touches the real workspace.
      </p>
      <div id={CAPTCHA_ID} />
      <Button
        type="button"
        onClick={stalled ? () => openPage(window.location.pathname) : run}
        disabled={working && !stalled}
        aria-disabled={working && !stalled}
      >
        {buttonText}
      </Button>
      <p role="status" aria-live="polite" className="text-sm" data-testid="triage-demo-status">
        {statusText}
      </p>
    </section>
  );
}

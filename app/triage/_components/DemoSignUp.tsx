"use client";

/**
 * "Try the triage demo": first asks the portal server whether a demo
 * sandbox is free (GET /triage/demo/capacity), and stops with a plain
 * message when none is or the check fails, so no account is made for a
 * demo that cannot start. Then signs the visitor up with a generated
 * username and password through the sign-in provider's own sign-up flow
 * in the browser, so its bot protection runs (the element with id
 * clerk-captcha is where its check appears), has the portal server start
 * the demo workspace (POST /triage/demo) and opens /triage.
 *
 * When the demo still cannot start after this click made the account,
 * the server deletes that account and the browser signs out of it, so a
 * refused visitor keeps no account. A visitor who is already signed in
 * skips the capacity check and the sign-up, and their account is never
 * deleted.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useClerk, useSignUp } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { demoPassword, demoUsername } from "@/lib/auth/demo-credentials";
import { TRIAGE_PATH } from "@/lib/auth/config";
import type { DemoCapacityResult, DemoResult } from "@/lib/triage-actions";

type State = { kind: "idle" } | { kind: "working" } | { kind: "error"; message: string };

const SIGN_UP_REFUSED =
  "The demo sign-up did not go through. If a check appeared, complete it and try again; otherwise try again later.";

type Props = {
  startDemo: (options: { discardOnFailure: boolean }) => Promise<DemoResult>;
  checkCapacity: () => Promise<DemoCapacityResult>;
};

export function DemoSignUp({ startDemo, checkCapacity }: Props) {
  const { signUp } = useSignUp();
  const { isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });

  async function run() {
    setState({ kind: "working" });
    // True when this click makes the account; only then may a failed demo remove it.
    const createsAccount = !isSignedIn;
    try {
      if (createsAccount) {
        const capacity = await checkCapacity();
        if (capacity.kind !== "available") {
          setState({ kind: "error", message: capacity.message });
          return;
        }
        const created = await signUp.password({ username: demoUsername(), password: demoPassword() });
        if (created.error || signUp.status !== "complete") {
          setState({ kind: "error", message: SIGN_UP_REFUSED });
          return;
        }
        const finished = await signUp.finalize();
        if (finished.error) {
          setState({ kind: "error", message: SIGN_UP_REFUSED });
          return;
        }
      }
      const result = await startDemo({ discardOnFailure: createsAccount });
      if (result.kind === "ok") {
        router.replace(TRIAGE_PATH);
        router.refresh();
        return;
      }
      if (result.accountRemoved) {
        try {
          // A callback in place of a redirect, so this page stays and shows why.
          await signOut(() => undefined);
        } catch {
          // The account is already gone on the server; its session ends with it.
        }
      }
      setState({ kind: "error", message: result.message });
    } catch {
      setState({ kind: "error", message: "Something went wrong starting the demo. Try again later." });
    }
  }

  const working = state.kind === "working";
  return (
    <section aria-labelledby="triage-demo-heading" className="space-y-3 rounded-lg border border-border bg-card p-5">
      <h2 id="triage-demo-heading" className="text-lg font-semibold">
        Try the triage demo
      </h2>
      <p className="text-sm text-muted-foreground">
        No account needed. The demo gives you a private sandbox for 24 hours, seeded with recent flags, where you can
        acknowledge flags, change their status and add notes. Nothing you do there touches the real workspace.
      </p>
      <div id="clerk-captcha" />
      <Button type="button" onClick={run} disabled={working} aria-disabled={working}>
        {working ? "Starting the demo" : "Try the triage demo"}
      </Button>
      <p role="status" aria-live="polite" className="text-sm" data-testid="triage-demo-status">
        {state.kind === "error" ? state.message : working ? "Starting the demo." : ""}
      </p>
    </section>
  );
}

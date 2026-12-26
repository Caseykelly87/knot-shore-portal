import { SignIn } from "@clerk/nextjs";
import { SIGN_IN_PATH, TRIAGE_PATH } from "@/lib/auth/config";
import { DemoSignUp } from "@/app/triage/_components/DemoSignUp";
import { demoCapacityAction, reportDemoCleanupFailure, startDemoAction } from "@/app/triage/actions";

/**
 * Sign-in for triage: the provider's username and password sign-in, for
 * the owner and any account the owner made, and the demo button for
 * everyone else. The provider's later steps are paths below this one.
 */
export default function TriageSignInPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Exception triage</h1>
        <p className="text-muted-foreground">
          Signed-in users acknowledge flags, set their status and keep notes, with every change recorded. The public
          pages stay open to everyone without signing in.
        </p>
      </header>
      <div className="grid gap-6 md:grid-cols-2">
        <DemoSignUp
          startDemo={startDemoAction}
          checkCapacity={demoCapacityAction}
          reportCleanupFailure={reportDemoCleanupFailure}
        />
        <section aria-labelledby="triage-sign-in-heading" className="space-y-3">
          <h2 id="triage-sign-in-heading" className="text-lg font-semibold">
            Sign in
          </h2>
          <SignIn
            routing="path"
            path={SIGN_IN_PATH}
            fallbackRedirectUrl={TRIAGE_PATH}
            appearance={{ elements: { footerAction: "hidden" } }}
          />
        </section>
      </div>
    </div>
  );
}

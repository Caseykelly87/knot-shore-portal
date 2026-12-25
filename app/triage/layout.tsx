import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClerkProvider } from "@clerk/nextjs";
import { SIGN_IN_PATH, TRIAGE_PATH, isTriageEnabled } from "@/lib/auth/config";
import { TriageAccountLink } from "@/app/triage/_components/TriageAccountLink";

/**
 * The sign-in provider wraps this segment only, never the root layout, so
 * a public page loads no sign-in script and reads no cookie. Every triage
 * page is one user's view and renders per request. TriageAccountLink
 * shows the signed-in state in the site header on triage pages.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Triage | Knot Shore Portal",
  robots: { index: false, follow: false },
};

export default function TriageLayout({ children }: { children: React.ReactNode }) {
  // The proxy answers 404 first; this keeps a disabled deployment from
  // rendering the provider (which needs keys) if the proxy is bypassed.
  if (!isTriageEnabled()) notFound();
  return (
    <ClerkProvider
      signInUrl={SIGN_IN_PATH}
      signUpUrl={SIGN_IN_PATH}
      signInFallbackRedirectUrl={TRIAGE_PATH}
      signUpFallbackRedirectUrl={TRIAGE_PATH}
      afterSignOutUrl={SIGN_IN_PATH}
    >
      <TriageAccountLink />
      {children}
    </ClerkProvider>
  );
}

import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { SIGN_IN_PATH } from "@/lib/auth/config";

const LINK = "underline decoration-brand-sea-glass/60 underline-offset-2 hover:text-brand-kelp-green";

/** The signed-in pages: their own small menu and the sign-out button. */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
      <nav aria-label="Triage" className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-3 text-sm">
        <div className="flex items-center gap-5">
          <Link href="/triage" className={LINK}>
            Flags
          </Link>
          <Link href="/triage/orphans" className={LINK}>
            Orphans
          </Link>
        </div>
        <SignOutButton redirectUrl={SIGN_IN_PATH}>
          <button
            type="button"
            className="rounded-md border border-border px-3 py-1.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign out
          </button>
        </SignOutButton>
      </nav>
      {children}
    </div>
  );
}

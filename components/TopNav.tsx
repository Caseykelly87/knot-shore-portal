"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard" },
  { href: "/stores", label: "Stores" },
  { href: "/departments", label: "Departments" },
  { href: "/exceptions", label: "Exceptions" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/about", label: "About" },
];

/**
 * On triage pages the header's right end is left empty with this id, and
 * the triage layout fills it with the signed-in state
 * (app/triage/_components/TriageAccountLink.tsx). The header itself never
 * reads a session, so public pages stay cookie-free and load no sign-in
 * script.
 */
export const ACCOUNT_SLOT_ID = "top-nav-account";

/**
 * A focus outline in the header's light text colour, so a keyboard user
 * can see which link has focus against the dark header. Exported for the
 * triage sign-in link, which is drawn into the header.
 */
export const HEADER_FOCUS =
  "rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-salt-white";

interface TopNavProps {
  /**
   * Show the "Sign in" link to /triage. The root layout passes whether
   * TRIAGE_ENABLED is "true" when the page is built; the link is the same
   * for every visitor and reads no session.
   */
  showSignIn?: boolean;
}

function isTriagePage(pathname: string | null): boolean {
  return pathname === "/triage" || (pathname?.startsWith("/triage/") ?? false);
}

export function TopNav({ showSignIn = false }: TopNavProps) {
  const pathname = usePathname();

  return (
    <header className="bg-brand-deep-navy text-brand-salt-white">
      <div className="mx-auto max-w-7xl px-6 py-3 flex items-center gap-8 text-sm">
        <Link href="/" className={cn("flex items-baseline gap-2 group", HEADER_FOCUS)}>
          <span className="font-display text-xl tracking-tight text-brand-salt-white">
            Knot Shore Grocery
          </span>
          <span className="text-xs uppercase tracking-widest text-brand-sea-glass">
            Portal
          </span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-5">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "py-1 border-b-2 transition-colors",
                  HEADER_FOCUS,
                  isActive
                    ? "font-medium text-brand-salt-white border-brand-sea-glass"
                    : "text-brand-salt-white/70 border-transparent hover:text-brand-salt-white",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        {showSignIn && isTriagePage(pathname) && (
          // Filled by the triage layout, which knows whether the visitor is signed in.
          <div id={ACCOUNT_SLOT_ID} className="ml-auto py-1" data-testid="top-nav-account" />
        )}
        {showSignIn && !isTriagePage(pathname) && (
          // Not prefetched: a public page never requests a triage page on its own.
          <Link
            href="/triage"
            prefetch={false}
            className={cn("ml-auto py-1 text-brand-salt-white/70 hover:text-brand-salt-white", HEADER_FOCUS)}
          >
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

"use client";

/**
 * The site header's sign-in state on triage pages. The header (a public
 * component that never reads a session) leaves an empty place with id
 * ACCOUNT_SLOT_ID on triage pages; this component, inside the sign-in
 * provider, fills it: "Signed in as" and the username, or a "Sign in"
 * link while signed out. Nothing shows until the provider has loaded, so
 * the header never says "Sign in" to a signed-in visitor.
 */

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth, useUser } from "@clerk/nextjs";
import { ACCOUNT_SLOT_ID, HEADER_FOCUS } from "@/components/TopNav";
import { SIGN_IN_PATH, TRIAGE_PATH } from "@/lib/auth/config";

const LINK = `text-brand-salt-white/70 hover:text-brand-salt-white ${HEADER_FOCUS}`;

const noSubscription = () => () => {};
const findSlot = () => document.getElementById(ACCOUNT_SLOT_ID);
const noSlotOnServer = () => null;

export function TriageAccountLink() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  // Read on every render, and a route change renders again, since the
  // header draws the place only on triage pages. Null on the server.
  usePathname();
  const slot = useSyncExternalStore(noSubscription, findSlot, noSlotOnServer);

  if (!slot || !isLoaded) return null;
  const content = isSignedIn ? (
    <Link href={TRIAGE_PATH} className={LINK} data-testid="triage-signed-in">
      Signed in{user?.username ? ` as ${user.username}` : ""}
    </Link>
  ) : (
    <Link href={SIGN_IN_PATH} className={LINK}>
      Sign in
    </Link>
  );
  return createPortal(content, slot);
}

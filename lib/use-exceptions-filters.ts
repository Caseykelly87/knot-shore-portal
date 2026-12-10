"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { exceptionsHref, hasFilters, type ExceptionsQuery } from "@/lib/exceptions-query";

/**
 * Filter changes for the exceptions page.
 *
 * The view lives in the URL and the server reads it; the hook only moves
 * the URL. It takes the view the server rendered, so it never reads the
 * search string itself. A filter change goes back to the first page,
 * because the old page number may be past the end of the new results.
 * pending is true while the server renders the new view.
 */
export function useExceptionsFilters(query: ExceptionsQuery) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const go = useCallback(
    (next: ExceptionsQuery) => {
      startTransition(() => router.push(exceptionsHref(next, pathname), { scroll: false }));
    },
    [router, pathname],
  );

  const updateFilters = useCallback(
    (updates: Partial<Omit<ExceptionsQuery, "page">>) => go({ ...query, ...updates, page: 1 }),
    [go, query],
  );

  const clearFilters = useCallback(() => go({ page: 1 }), [go]);

  return { updateFilters, clearFilters, hasActiveFilters: hasFilters(query), pending };
}

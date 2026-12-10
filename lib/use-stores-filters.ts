"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useCallback, useMemo } from "react";
import { readStoresFilters, storesFiltersQuery, type StoresFilters } from "@/lib/stores-filters";

/**
 * URL-synced filters and sort for the store list. No state of its own:
 * the filters are read from the URL on every render and a change pushes
 * a new URL, as useExceptionsFilters does for the exceptions page.
 */
export function useStoresFilters() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const filters = useMemo(() => readStoresFilters(new URLSearchParams(searchParams.toString())), [searchParams]);

  const go = useCallback(
    (next: StoresFilters) => {
      const query = storesFiltersQuery(next);
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const updateFilters = useCallback(
    (updates: Partial<StoresFilters>) => go({ ...filters, ...updates }),
    [filters, go],
  );

  const clearFilters = useCallback(() => go({ sort: filters.sort, dir: filters.dir }), [filters, go]);

  const hasActiveFilters = Boolean(filters.region || filters.city || filters.profile);

  return { filters, updateFilters, clearFilters, hasActiveFilters };
}

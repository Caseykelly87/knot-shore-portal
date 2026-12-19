import { Suspense } from "react";
import { fetchStoresIndexData } from "@/lib/stores-index-data";
import { StoresIndexClient, StoresIndexView } from "@/components/stores/StoresIndexClient";
import { DataFreshness } from "@/components/DataFreshness";
import { DEFAULT_STORES_FILTERS } from "@/lib/stores-filters";
import { formatCount } from "@/lib/formatters";

// Rendered again at least hourly from the cached API results (no API
// call), so the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

export default async function StoresIndexPage() {
  const { entries, freshness } = await fetchStoresIndexData();

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-8">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
          Stores
        </h1>
        <p className="text-muted-foreground">
          Knot Shore Grocery: {formatCount(entries.length)} open stores
        </p>
        <DataFreshness freshness={freshness} page="/stores" />
      </header>

      <p className="text-sm text-muted-foreground max-w-3xl">
        The fictional Knot Shore Grocery chain on the Missouri side of the St. Louis area. The
        list holds every store open by the last date of the data; a store appears on its
        opening day. Each store has a trade-area profile, and sales totals and exception counts
        cover the full available window. Filter by region, city or profile, and sort by any
        column; the choice is kept in the address, so a filtered list can be shared.
      </p>

      {/* The fallback is the same table with the default sort, so the list
          is in the server-rendered HTML before the browser reads the URL. */}
      <Suspense fallback={<StoresIndexView entries={entries} filters={DEFAULT_STORES_FILTERS} />}>
        <StoresIndexClient entries={entries} />
      </Suspense>
    </div>
  );
}

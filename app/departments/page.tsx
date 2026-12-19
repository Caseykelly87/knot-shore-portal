import { fetchDepartmentsIndexData } from "@/lib/departments-index-data";
import { DepartmentsIndexClient } from "@/components/departments/DepartmentsIndexClient";
import { DataFreshness } from "@/components/DataFreshness";

// Rendered again at least hourly from the cached API results (no API
// call), so the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatMonthYear(iso: string): string {
  const [year, month] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

export default async function DepartmentsIndexPage() {
  const { entries, windowStart, windowEnd, totalStores, freshness } =
    await fetchDepartmentsIndexData();

  const windowText =
    windowStart && windowEnd
      ? `${formatMonthYear(windowStart)} through ${formatMonthYear(windowEnd)}`
      : null;

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-8">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
          Departments
        </h1>
        <p className="text-muted-foreground">
          Knot Shore Grocery: performance across product departments
        </p>
        <DataFreshness freshness={freshness} page="/departments" />
      </header>

      <p className="text-sm text-muted-foreground max-w-3xl">
        Ten product departments span the fictional Knot Shore Grocery chain. Each
        card aggregates sales, transactions, and gross-margin context across
        the {entries.length === 0 ? "available window" : "stores carrying that department"}
        {windowText ? ` (${windowText}).` : "."}
      </p>

      <DepartmentsIndexClient entries={entries} totalStores={totalStores} />
    </div>
  );
}

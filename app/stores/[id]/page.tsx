import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchStoreData, type StoreData } from "@/lib/store-data";
import { StoreHeader } from "@/components/store-drilldown/StoreHeader";
import { StoreKPICards } from "@/components/store-drilldown/StoreKPICards";
import { DepartmentMixChart } from "@/components/store-drilldown/DepartmentMixChart";
import { YearOverYearChart } from "@/components/store-drilldown/YearOverYearChart";
import { TopDepartmentsChart } from "@/components/store-drilldown/TopDepartmentsChart";
import { StoreAnomaliesCard } from "@/components/store-drilldown/StoreAnomaliesCard";
import { NoOfflineCopyError, NotFoundError } from "@/lib/errors";
import { DataFreshness } from "@/components/DataFreshness";
import { parseRouteId } from "@/lib/route-id";
import { STORE_IDS } from "@/lib/generated/chain-ids";

// Built at build time for every store and kept in the page cache until
// the pipeline job revalidates the data tag, like the index pages, so a
// visitor never waits on an API that is starting from zero. Rendered
// again at least hourly from the cached API results (no API call), so
// the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

// Any other id is rendered on its first request and cached under the
// data tag like the built ones, so a store that opens after the build
// appears without a rebuild. An id the API does not list (unknown, or a
// store not open yet) is a 404, cached until the next revalidation,
// which clears it on the store's opening day. This is Next's default;
// it is stated because the live chain depends on it.
export const dynamicParams = true;

// The ids the build prerenders: the stores in the API snapshots
// (scripts/generate-chain-pages.ts). Not the whole chain; see above.
export function generateStaticParams(): Array<{ id: string }> {
  return STORE_IDS.map((id) => ({ id: String(id) }));
}

interface StorePageProps {
  params: Promise<{ id: string }>;
}

export default async function StorePage({ params }: StorePageProps) {
  const { id } = await params;
  const storeId = parseRouteId(id);
  // Any positive integer is looked up; a store missing from dim_stores
  // becomes a 404 through NotFoundError below.
  if (storeId === null || storeId < 1) {
    notFound();
  }

  let data: StoreData;
  try {
    data = await fetchStoreData(storeId);
  } catch (err) {
    // Only a store missing from the data is a 404; an upstream failure
    // goes to error.tsx so it is not reported as "not found".
    if (err instanceof NotFoundError) notFound();
    if (err instanceof NoOfflineCopyError) return <StoreWithoutOfflineCopy storeId={storeId} />;
    throw err;
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-8">
      <StoreHeader
        storeName={data.storeName}
        street={data.street}
        subdivision={data.subdivision}
        city={data.city}
        zip={data.zip}
        region={data.region}
        tradeAreaProfile={data.tradeAreaProfile}
        sqft={data.sqft}
        openDate={data.openDate}
      />

      <DataFreshness freshness={data.freshness} page={`/stores/${storeId}`} />

      <StoreKPICards
        periodLabel={data.periodLabel}
        totalSales={data.totalSales}
        totalTransactions={data.totalTransactions}
        activeExceptions={data.activeExceptions}
        avgLaborCostPct={data.avgLaborCostPct}
      />

      <YearOverYearChart
        data={data.yoyTrend}
        currentYear={data.currentYear}
        priorYear={data.priorYear}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <DepartmentMixChart data={data.departmentMix} />
        </div>
        <StoreAnomaliesCard storeId={storeId} anomalies={data.anomalies} />
      </div>

      <TopDepartmentsChart data={data.topDepartments} />
    </div>
  );
}

/** A store that opened after the build, asked for while the API is down. */
function StoreWithoutOfflineCopy({ storeId }: { storeId: number }) {
  return (
    <div className="mx-auto max-w-7xl px-6 py-16 text-center space-y-4" data-testid="store-no-offline-copy">
      <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Store {storeId}</h1>
      <p className="text-muted-foreground max-w-2xl mx-auto">
        The data API could not be reached, and Store {storeId} has no offline copy: the portal&apos;s
        offline data was captured before it opened. Try again in a few minutes.
      </p>
      <Link href="/stores" className="inline-block text-sm underline text-muted-foreground hover:text-foreground">
        See all stores
      </Link>
    </div>
  );
}

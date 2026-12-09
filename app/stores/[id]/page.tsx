import { notFound } from "next/navigation";
import { fetchStoreData, type StoreData } from "@/lib/store-data";
import { StoreHeader } from "@/components/store-drilldown/StoreHeader";
import { StoreKPICards } from "@/components/store-drilldown/StoreKPICards";
import { DepartmentMixChart } from "@/components/store-drilldown/DepartmentMixChart";
import { YearOverYearChart } from "@/components/store-drilldown/YearOverYearChart";
import { TopDepartmentsChart } from "@/components/store-drilldown/TopDepartmentsChart";
import { StoreAnomaliesCard } from "@/components/store-drilldown/StoreAnomaliesCard";
import { NotFoundError } from "@/lib/errors";
import { DataFreshness } from "@/components/DataFreshness";
import { parseRouteId } from "@/lib/route-id";
import { STORE_IDS } from "@/lib/generated/chain-ids";

// Built at build time for every store and kept in the page cache until
// the pipeline job revalidates the data tag, like the index pages, so a
// visitor never waits on an API that is starting from zero. Rendered
// again at least hourly from the cached API results (no API call), so
// the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

// The ids come from the API snapshots (scripts/generate-chain-pages.ts).
export function generateStaticParams(): Array<{ id: string }> {
  return STORE_IDS.map((id) => ({ id: String(id) }));
}

interface StorePageProps {
  params: { id: string };
}

export default async function StorePage({ params }: StorePageProps) {
  const storeId = parseRouteId(params.id);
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

      <DataFreshness freshness={data.freshness} />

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

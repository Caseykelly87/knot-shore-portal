import { notFound } from "next/navigation";
import {
  fetchDepartmentData,
  isValidDepartmentId,
  type DepartmentData,
} from "@/lib/department-data";
import { DepartmentHeader } from "@/components/departments/DepartmentHeader";
import { DepartmentKPICards } from "@/components/departments/DepartmentKPICards";
import { DepartmentByStoreChart } from "@/components/departments/DepartmentByStoreChart";
import { DepartmentTrendChart } from "@/components/departments/DepartmentTrendChart";
import { NotFoundError } from "@/lib/errors";
import { DataFreshness } from "@/components/DataFreshness";
import { parseRouteId } from "@/lib/route-id";
import { DEPARTMENT_IDS } from "@/lib/generated/chain-ids";

// Built at build time for every department and kept in the page cache
// until the pipeline job revalidates the data tag, like the index pages,
// so a visitor never waits on an API that is starting from zero.
// Rendered again at least hourly from the cached API results (no API
// call), so the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

// Any other id is rendered on its first request (Next's default, stated
// as on the store page); an id the API does not know is a 404.
export const dynamicParams = true;

// The ids come from the API snapshots (scripts/generate-chain-pages.ts).
export function generateStaticParams(): Array<{ id: string }> {
  return DEPARTMENT_IDS.map((id) => ({ id: String(id) }));
}

interface DepartmentPageProps {
  params: Promise<{ id: string }>;
}

export default async function DepartmentPage({ params }: DepartmentPageProps) {
  const { id } = await params;
  const departmentId = parseRouteId(id);
  if (departmentId === null || !isValidDepartmentId(departmentId)) {
    notFound();
  }

  let data: DepartmentData;
  try {
    data = await fetchDepartmentData(departmentId);
  } catch (err) {
    // Only an unknown department is a 404; an upstream failure goes to
    // error.tsx so it is not reported as "not found".
    if (err instanceof NotFoundError) notFound();
    throw err;
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-8">
      <DepartmentHeader
        departmentName={data.departmentName}
        windowStart={data.windowStart}
        windowEnd={data.windowEnd}
        storeCoverage={data.storeCoverage}
        totalStores={data.totalStores}
      />

      <DataFreshness freshness={data.freshness} page={`/departments/${departmentId}`} />

      <DepartmentKPICards
        totalSales={data.totalSales}
        totalTransactions={data.totalTransactions}
        avgDailySales={data.avgDailySales}
        revenueShare={data.revenueShare}
        kpiDeltas={data.kpiDeltas}
      />

      <DepartmentByStoreChart data={data.byStore} />

      <DepartmentTrendChart data={data.trend} />
    </div>
  );
}

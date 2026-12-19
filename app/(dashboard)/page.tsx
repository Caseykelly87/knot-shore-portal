import { fetchDashboardData } from "@/lib/dashboard-data";
import { KPICardsRow } from "@/components/dashboard/KPICardsRow";
import { SalesTrendChart } from "@/components/dashboard/SalesTrendChart";
import { TopStoresChart } from "@/components/dashboard/TopStoresChart";
import { ExceptionSeverityCard } from "@/components/dashboard/ExceptionSeverityCard";
import { DashboardWindowIndicator } from "@/components/dashboard/DashboardWindowIndicator";
import { TradeAreaComparison } from "@/components/dashboard/TradeAreaComparison";
import { DataFreshness } from "@/components/DataFreshness";

// Rendered again at least hourly from the cached API results (no API
// call), so the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

export default async function DashboardPage() {
  const data = await fetchDashboardData();

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-8">
      <header className="space-y-3">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
          Performance Overview
        </h1>
        <DashboardWindowIndicator
          windowStartDate={data.windowStartDate}
          windowEndDate={data.windowEndDate}
          periods={data.periods}
        />
        <DataFreshness freshness={data.freshness} page="/" />
      </header>

      <p className="max-w-3xl text-sm text-muted-foreground" data-testid="portfolio-intro">
        Knot Shore is a fictional grocery chain. This is a portfolio project built to learn and
        demonstrate data engineering and analytics engineering: a simulator generates daily
        sales, a pipeline validates and loads them, and this portal reports on the result.
      </p>

      <p className="max-w-3xl text-muted-foreground">
        This page is the start-of-day view for operations leads and regional managers across the
        stores of the Knot Shore Grocery chain. It shows period-level revenue and transaction totals
        against prior-period and year-over-year baselines, the leading stores by revenue, the
        exception severity breakdown, and a trade-area comparison. From here a viewer decides
        which stores need a closer look, which exceptions are worth triaging today, and which
        trade-area patterns are worth pursuing further.
      </p>

      <KPICardsRow data={data} />
      <SalesTrendChart data={data.dailyTrend} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <TopStoresChart data={data.topStores} />
        </div>
        <ExceptionSeverityCard counts={data.exceptionSeverityCounts} />
      </div>

      <TradeAreaComparison summaries={data.tradeAreaSummaries} />
    </div>
  );
}

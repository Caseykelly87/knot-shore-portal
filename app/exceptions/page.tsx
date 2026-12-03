import { Suspense } from "react";
import { fetchExceptionsData } from "@/lib/exceptions-data-server";
import { ExceptionsContent } from "@/components/exceptions/ExceptionsContent";
import { ExceptionsContext } from "@/components/exceptions/ExceptionsContext";
import { formatCount, formatIsoDate } from "@/lib/formatters";
import { DataFreshness } from "@/components/DataFreshness";

// Rendered again at least hourly from the cached API results (no API
// call), so the stale badge follows the date between pipeline runs.
export const revalidate = 3600;

export default async function ExceptionsPage() {
  const data = await fetchExceptionsData();
  const span =
    data.windowStart && data.windowEnd
      ? ` from ${formatIsoDate(data.windowStart)} to ${formatIsoDate(data.windowEnd)}`
      : "";

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
          Exceptions
        </h1>
        <p className="text-muted-foreground">
          Operational triage view across all stores. {formatCount(data.totalFlags)} exceptions
          flagged{span}.
        </p>
        <DataFreshness freshness={data.freshness} />
      </header>

      <ExceptionsContext
        totalFlags={data.totalFlags}
        storeCount={data.storeCount}
        windowStart={data.windowStart}
        windowEnd={data.windowEnd}
      />

      {data.truncated ? (
        <p
          role="status"
          data-testid="exceptions-truncated"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          This table holds the newest {formatCount(data.rows.length)} of{" "}
          {formatCount(data.totalFlags)} flags. The counts and filters below cover those{" "}
          {formatCount(data.rows.length)} only.
        </p>
      ) : null}

      <Suspense>
        <ExceptionsContent data={data} />
      </Suspense>
    </div>
  );
}

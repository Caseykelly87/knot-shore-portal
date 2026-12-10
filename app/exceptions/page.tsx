import { fetchExceptionsPage } from "@/lib/exceptions-data-server";
import { parseExceptionsQuery } from "@/lib/exceptions-query";
import { ExceptionsContent } from "@/components/exceptions/ExceptionsContent";
import { ExceptionsContext } from "@/components/exceptions/ExceptionsContext";
import { formatCount, formatIsoDate } from "@/lib/formatters";
import { DataFreshness } from "@/components/DataFreshness";

// The view (filters and page) is in the URL, so the page renders per
// request; each view's API answer is cached under the data tag and
// cleared with the rest after a pipeline run. The hourly ceiling matches
// the other data pages for the stale badge.
export const revalidate = 3600;

interface ExceptionsPageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

export default async function ExceptionsPage({ searchParams = {} }: ExceptionsPageProps) {
  const data = await fetchExceptionsPage(parseExceptionsQuery(searchParams));
  const { window } = data;
  const span =
    window.start && window.end ? ` from ${formatIsoDate(window.start)} to ${formatIsoDate(window.end)}` : "";

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
          Exceptions
        </h1>
        <p className="text-muted-foreground">
          Operational triage view across all stores. {formatCount(window.total)} exceptions
          flagged{span}.
        </p>
        <DataFreshness freshness={data.freshness} />
      </header>

      <ExceptionsContext
        totalFlags={window.total}
        storeDays={window.storeDays}
        windowStart={window.start}
        windowEnd={window.end}
      />

      {data.offlineCopy ? (
        <p
          role="status"
          data-testid="exceptions-offline-copy"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          The offline copy holds the newest {formatCount(data.offlineCopy.held)} of{" "}
          {formatCount(data.offlineCopy.of)} flags. The table, filters and pages below cover those{" "}
          {formatCount(data.offlineCopy.held)}; the severity counts cover all{" "}
          {formatCount(data.offlineCopy.of)}.
        </p>
      ) : null}

      <ExceptionsContent data={data} />
    </div>
  );
}

import Link from "next/link";
import { fetchExceptionsPage, type ExceptionsPageData } from "@/lib/exceptions-data-server";
import { exceptionsHref, parseExceptionsQuery } from "@/lib/exceptions-query";
import { ExceptionsContent } from "@/components/exceptions/ExceptionsContent";
import { ExceptionsContext } from "@/components/exceptions/ExceptionsContext";
import { formatCount, formatIsoDate } from "@/lib/formatters";
import { DataFreshness } from "@/components/DataFreshness";

// The view (filters and page) is in the URL, so the page renders per
// request and judges the stale badge on each render; each view's API
// answer is cached under the data tag and cleared with the rest after a
// pipeline run.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

interface ExceptionsPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

/** What the offline copy covers, when the page came from it and that matters to the reader. */
function OfflineCopyNotice({ data }: { data: ExceptionsPageData }) {
  const copy = data.offlineCopy;
  if (!copy) return null;
  const span = `${formatIsoDate(copy.start)} to ${formatIsoDate(copy.end)}`;
  let text: string;
  if (copy.range === "outside") {
    text = `This range is not in the offline copy, which covers ${span}. Its flags are unknown here, not zero.`;
  } else if (copy.range === "partly-outside") {
    const from = data.query.dateFrom && data.query.dateFrom > copy.start ? data.query.dateFrom : copy.start;
    const to = data.query.dateTo && data.query.dateTo < copy.end ? data.query.dateTo : copy.end;
    text = `Part of this range is not in the offline copy, which covers ${span}. The rows and counts below cover ${formatIsoDate(from)} to ${formatIsoDate(to)} only; flags outside that span are unknown here.`;
  } else if (copy.held < copy.of) {
    text = `The offline copy holds the newest ${formatCount(copy.held)} of ${formatCount(copy.of)} flags, from ${span}.`;
    if (!data.query.dateFrom && !data.query.dateTo) {
      text += ` The table, filters and pages below cover those ${formatCount(copy.held)}; the severity counts cover all ${formatCount(copy.of)}.`;
    }
  } else {
    return null;
  }
  return (
    <p
      role="status"
      data-testid="exceptions-offline-copy"
      className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      {text}
    </p>
  );
}

export default async function ExceptionsPage({ searchParams }: ExceptionsPageProps) {
  const query = (await searchParams) ?? {};
  const data = await fetchExceptionsPage(parseExceptionsQuery(query));
  const { window } = data;
  const span =
    window.start && window.end ? ` from ${formatIsoDate(window.start)} to ${formatIsoDate(window.end)}` : "";

  if (data.offlineCopy?.range === "outside") {
    return (
      <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        <header className="space-y-2">
          <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
            Exceptions
          </h1>
          <p className="text-muted-foreground" data-testid="exceptions-unavailable">
            Exceptions for this range are unavailable.{" "}
            <Link href={exceptionsHref({ page: 1 })} className="underline hover:text-foreground">
              Show every flag the copy holds
            </Link>
            .
          </p>
          <DataFreshness freshness={data.freshness} page="/exceptions" />
        </header>
        <OfflineCopyNotice data={data} />
      </div>
    );
  }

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
        <DataFreshness freshness={data.freshness} page="/exceptions" />
      </header>

      <ExceptionsContext
        totalFlags={window.total}
        storeDays={window.storeDays}
        windowStart={window.start}
        windowEnd={window.end}
      />

      <OfflineCopyNotice data={data} />

      <ExceptionsContent data={data} />
    </div>
  );
}

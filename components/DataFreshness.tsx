import { SOURCE_LABELS, type PageFreshness } from "@/lib/data-source-state";
import { formatIsoDate } from "@/lib/formatters";

/**
 * The source and coverage of the data on a page, read from the page's
 * own data. Rendered inside every data page, so it reports what that
 * page was actually built from, including a fallback to fixtures.
 *
 * data-served-from says which part of the API answered (mart, landing
 * tables or its files) for acceptance checks; it is not shown, and it is
 * left out when the page does not know it.
 */

function note(freshness: PageFreshness): string | null {
  if (freshness.source === "api-fixture") {
    return "The API's database is not available, so it is serving its bundled fixtures.";
  }
  if (freshness.portalReason === "upstream_failed") {
    return "The API could not be reached when this page was built; it is built again from the API within the hour.";
  }
  if (freshness.portalReason === "offline") {
    return "Demo mode: the bundled reference data.";
  }
  return null;
}

export function DataFreshness({ freshness }: { freshness: PageFreshness }) {
  const live = freshness.source === "database";
  const detail = note(freshness);
  return (
    <div
      data-testid="data-freshness"
      data-source={freshness.source}
      data-through={freshness.dataThrough ?? ""}
      data-stale={freshness.stale ? "true" : "false"}
      data-served-from={freshness.servedFrom}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
    >
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${
          live
            ? "bg-brand-kelp-green/10 text-brand-kelp-green border-brand-kelp-green/30"
            : "bg-severity-warning/10 text-severity-warning-strong border-severity-warning/30"
        }`}
      >
        Source: {SOURCE_LABELS[freshness.source]}
      </span>
      <span>
        {freshness.dataThrough
          ? `Data through ${formatIsoDate(freshness.dataThrough)}`
          : "No data loaded yet"}
      </span>
      {freshness.stale ? (
        <span className="inline-flex items-center rounded-full border border-severity-critical/30 bg-severity-critical/10 px-2.5 py-0.5 font-medium text-severity-critical-strong">
          Stale
        </span>
      ) : null}
      {detail ? <span>{detail}</span> : null}
    </div>
  );
}

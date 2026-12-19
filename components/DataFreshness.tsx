import { SOURCE_LABELS, type PageFreshness } from "@/lib/data-source-state";
import { formatIsoDate } from "@/lib/formatters";
import { SNAPSHOT_DATA_START, SNAPSHOT_DATA_THROUGH } from "@/lib/api-snapshots";
import { API_BUNDLED_CHAIN } from "@/lib/about/platform-facts";
import { recordBuiltPage } from "@/lib/deploy/build-record";

/**
 * The source and coverage of the data on a page, read from the page's
 * own data. Rendered inside every data page, so it reports what that
 * page was actually built from, including a fallback to fixtures.
 *
 * data-served-from says which part of the API answered (mart, landing
 * tables or its files) for acceptance checks; it is not shown, and it is
 * left out when the page does not know it.
 */

/** What the bundled copies hold: the API's chain over the snapshots' frozen window. */
const FROZEN_WINDOW = `the ${API_BUNDLED_CHAIN} chain's frozen window, ${formatIsoDate(SNAPSHOT_DATA_START)} to ${formatIsoDate(SNAPSHOT_DATA_THROUGH)}`;

function note(freshness: PageFreshness): string | null {
  if (freshness.source === "api-fixture") {
    return `The API is serving its bundled files instead of its database: ${FROZEN_WINDOW}.`;
  }
  if (freshness.portalReason === "upstream_failed") {
    return `The API could not be reached when this page was built, so it shows the portal's copy of ${FROZEN_WINDOW}; it is built again from the API on the first visit after 5 minutes.`;
  }
  if (freshness.portalReason === "offline") {
    return `Demo mode: ${FROZEN_WINDOW}.`;
  }
  return null;
}

/**
 * `page` is the route the line is on, such as "/stores/1". While `next
 * build` renders the page, the line records what the page was built from
 * under that route, for the page check after the build
 * (lib/deploy/build-record.ts).
 */
export function DataFreshness({ freshness, page }: { freshness: PageFreshness; page: string }) {
  recordBuiltPage({ path: page, source: freshness.source, through: freshness.dataThrough ?? "" });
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

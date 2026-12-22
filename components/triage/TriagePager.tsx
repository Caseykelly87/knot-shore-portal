import Link from "next/link";
import { formatCount } from "@/lib/formatters";
import { triageHref, type TriageQuery } from "@/lib/triage-query";

const LINK = "rounded-md border border-border px-3 py-1.5 text-sm text-brand-deep-navy hover:bg-muted transition-colors";
const DISABLED = "rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground opacity-50";

/** Previous and next links for the list, carrying the filters; nothing when one page holds every flag. */
export function TriagePager({ query, total, pageSize, shown }: { query: TriageQuery; total: number; pageSize: number; shown: number }) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  if (pageCount <= 1) return null;
  const first = (query.page - 1) * pageSize + 1;
  const last = first + shown - 1;
  const prev = query.page > 1 ? triageHref({ ...query, page: Math.min(query.page - 1, pageCount) }) : null;
  const next = query.page < pageCount ? triageHref({ ...query, page: query.page + 1 }) : null;
  return (
    <nav aria-label="Flag pages" className="flex items-center justify-between gap-4" data-testid="triage-pager">
      <p className="text-sm text-muted-foreground">
        {shown > 0
          ? `Showing ${formatCount(first)} to ${formatCount(last)} of ${formatCount(total)}`
          : `Page ${formatCount(query.page)} of ${formatCount(pageCount)}`}
      </p>
      <div className="flex gap-2">
        {prev ? <Link href={prev} rel="prev" className={LINK}>Previous</Link> : <span aria-disabled="true" className={DISABLED}>Previous</span>}
        {next ? <Link href={next} rel="next" className={LINK}>Next</Link> : <span aria-disabled="true" className={DISABLED}>Next</span>}
      </div>
    </nav>
  );
}

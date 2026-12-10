import Link from "next/link";
import { formatCount } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { exceptionsHref, type ExceptionsQuery } from "@/lib/exceptions-query";

interface ExceptionsPagerProps {
  query: ExceptionsQuery;
  total: number;
  pageSize: number;
  pageCount: number;
  /** Rows on this page. */
  shown: number;
}

const LINK =
  "rounded-md border border-border px-3 py-1.5 text-sm text-brand-deep-navy hover:bg-muted transition-colors";
const DISABLED = "rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground opacity-50";

/**
 * Previous and next links for the current view. They are plain links
 * carrying the filters, so paging works without JavaScript and every
 * page has its own URL. Nothing renders when everything fits one page.
 */
export function ExceptionsPager({ query, total, pageSize, pageCount, shown }: ExceptionsPagerProps) {
  if (pageCount <= 1) return null;
  const first = (query.page - 1) * pageSize + 1;
  const last = first + shown - 1;
  const prev = query.page > 1 ? exceptionsHref({ ...query, page: Math.min(query.page - 1, pageCount) }) : null;
  const next = query.page < pageCount ? exceptionsHref({ ...query, page: query.page + 1 }) : null;

  return (
    <nav aria-label="Exceptions pages" className="flex items-center justify-between gap-4 pt-4" data-testid="exceptions-pager">
      <p className="text-sm text-muted-foreground" role="status">
        {shown > 0
          ? `Showing ${formatCount(first)} to ${formatCount(last)} of ${formatCount(total)} (page ${formatCount(query.page)} of ${formatCount(pageCount)})`
          : `Page ${formatCount(query.page)} of ${formatCount(pageCount)}`}
      </p>
      <div className="flex gap-2">
        {prev ? (
          <Link href={prev} rel="prev" className={LINK}>
            Previous
          </Link>
        ) : (
          <span aria-disabled="true" className={cn(DISABLED)}>
            Previous
          </span>
        )}
        {next ? (
          <Link href={next} rel="next" className={LINK}>
            Next
          </Link>
        ) : (
          <span aria-disabled="true" className={cn(DISABLED)}>
            Next
          </span>
        )}
      </div>
    </nav>
  );
}

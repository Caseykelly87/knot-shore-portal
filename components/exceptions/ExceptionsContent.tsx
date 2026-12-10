"use client";

import Link from "next/link";
import { useState } from "react";
import { FilterSidebar } from "@/components/exceptions/FilterSidebar";
import { ExceptionTable } from "@/components/exceptions/ExceptionTable";
import { ExceptionDetailSheet } from "@/components/exceptions/ExceptionDetailSheet";
import { ExceptionsSummary } from "@/components/exceptions/ExceptionsSummary";
import { ExceptionsPager } from "@/components/exceptions/ExceptionsPager";
import { useExceptionsFilters } from "@/lib/use-exceptions-filters";
import { exceptionsHref, hasFilters } from "@/lib/exceptions-query";
import type { ExceptionRow } from "@/lib/exceptions-data";
import type { ExceptionsPageData } from "@/lib/exceptions-data-server";
import { cn } from "@/lib/utils";

interface ExceptionsContentProps {
  data: Omit<ExceptionsPageData, "freshness">;
}

/** Why the table is empty: nothing in the window, nothing matching, or a page past the end. */
function EmptyMessage({ data }: ExceptionsContentProps) {
  const { query, total, pageCount, window } = data;
  if (total > 0) {
    return (
      <>
        Page {query.page} is past the last page of these results.{" "}
        <Link href={exceptionsHref({ ...query, page: pageCount })} className="underline hover:text-foreground">
          Go to page {pageCount}
        </Link>
        .
      </>
    );
  }
  if (hasFilters(query) && window.total > 0) {
    return (
      <>
        No exceptions match the current filters.{" "}
        <Link href={exceptionsHref({ page: 1 })} className="underline hover:text-foreground">
          Clear filters
        </Link>
        .
      </>
    );
  }
  return <>No exceptions were flagged in this window.</>;
}

export function ExceptionsContent({ data }: ExceptionsContentProps) {
  const { updateFilters, clearFilters, pending } = useExceptionsFilters(data.query);
  const [selectedRow, setSelectedRow] = useState<ExceptionRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleRowSelect = (row: ExceptionRow) => {
    setSelectedRow(row);
    setSheetOpen(true);
  };

  return (
    <>
      <div className="space-y-6">
        <ExceptionsSummary
          query={data.query}
          window={data.window}
          matching={data.total}
          ruleOptions={data.ruleOptions}
        />

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1">
            <FilterSidebar
              query={data.query}
              ruleOptions={data.ruleOptions}
              storeOptions={data.storeOptions}
              matching={data.total}
              windowTotal={data.window.total}
              onChange={updateFilters}
              onClear={clearFilters}
            />
          </div>

          <div
            className={cn("lg:col-span-3 transition-opacity", pending && "opacity-60")}
            aria-busy={pending}
          >
            <ExceptionTable rows={data.rows} onRowSelect={handleRowSelect} empty={<EmptyMessage data={data} />} />
            <ExceptionsPager
              query={data.query}
              total={data.total}
              pageSize={data.pageSize}
              pageCount={data.pageCount}
              shown={data.rows.length}
            />
          </div>
        </div>
      </div>

      <ExceptionDetailSheet row={selectedRow} open={sheetOpen} onOpenChange={setSheetOpen} />
    </>
  );
}

"use client";

import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ExceptionRow } from "@/lib/exceptions-data";
import { ruleLabel } from "@/lib/rule-catalog";

interface ExceptionTableProps {
  rows: ExceptionRow[];
  onRowSelect: (row: ExceptionRow) => void;
  /** What to show when there are no rows. */
  empty?: React.ReactNode;
}

const SEVERITY_DOT_STYLES: Record<string, string> = {
  critical: "bg-severity-critical",
  warning: "bg-severity-warning",
  info: "bg-severity-info",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/**
 * One page of flags in the API's order: newest first, then store, then
 * rule. The server pages and filters, so the table does not re-sort: a
 * sort here would order one page, not the flags.
 */
export function ExceptionTable({ rows, onRowSelect, empty }: ExceptionTableProps) {
  if (rows.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground" data-testid="exceptions-empty">
          {empty ?? "No exceptions match the current filters."}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        <div className="max-h-[70vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card border-b border-border">
              <tr>
                <th className="text-left px-4 py-3 font-medium w-32">Severity</th>
                <th className="text-left px-4 py-3 font-medium w-32" aria-sort="descending">Date</th>
                <th className="text-left px-4 py-3 font-medium">Store</th>
                <th className="text-left px-4 py-3 font-medium w-44">Rule</th>
                <th className="text-left px-4 py-3 font-medium">Description</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={`${row.date}-${row.storeId}-${row.ruleId}-${i}`}
                  onClick={() => onRowSelect(row)}
                  className="border-b border-border last:border-b-0 hover:bg-muted/50 cursor-pointer transition-colors"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div
                        className={cn(
                          "h-2 w-2 rounded-full shrink-0",
                          SEVERITY_DOT_STYLES[row.severity] ?? "bg-muted-foreground",
                        )}
                      />
                      <span className="capitalize">{row.severity}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate(row.date)}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/stores/${row.storeId}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-brand-deep-navy underline decoration-brand-sea-glass/60 underline-offset-2 hover:decoration-brand-sea-glass hover:text-brand-kelp-green"
                    >
                      {row.storeName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs" title={row.ruleId}>
                    {ruleLabel(row.ruleId)}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {/* The row is clickable for pointer users; this button is the
                        keyboard and screen-reader way to open the same detail sheet. */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRowSelect(row);
                      }}
                      aria-label={`Show details: ${ruleLabel(row.ruleId)}, ${row.storeName}, ${formatDate(row.date)}`}
                      className="text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-kelp-green rounded-sm"
                    >
                      {row.description}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ExceptionSeverityCard } from "@/components/dashboard/ExceptionSeverityCard";
import { formatCount, formatIsoDate } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { ruleLabel } from "@/lib/rule-catalog";
import { exceptionsHref, hasFilters, type ExceptionsQuery } from "@/lib/exceptions-query";
import type { ExceptionsWindow } from "@/lib/exceptions-data-server";

/**
 * The strip above the table. The severity counts are the API's, over the
 * whole window, whatever the filters; the middle card counts the flags
 * the filters match; the rule list links each rule to its filtered view.
 * Counts by rule or by month are not part of the API's answer, so the
 * strip does not compute them from the one page of rows it has.
 */

interface ExceptionsSummaryProps {
  query: ExceptionsQuery;
  window: ExceptionsWindow;
  matching: number;
  ruleOptions: string[];
}

function MatchingCard({ query, window, matching }: Omit<ExceptionsSummaryProps, "ruleOptions">) {
  const filtered = hasFilters(query);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{filtered ? "Matching Exceptions" : "All Exceptions"}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="font-display text-3xl tabular-nums text-brand-deep-navy" data-testid="exceptions-matching-count">
          {formatCount(matching)}
        </p>
        <p className="text-sm text-muted-foreground">
          {filtered
            ? `of ${formatCount(window.total)} flagged in the window`
            : "flagged in the window"}
          {window.start && window.end
            ? `, ${formatIsoDate(window.start)} to ${formatIsoDate(window.end)}`
            : ""}
          .
        </p>
      </CardContent>
    </Card>
  );
}

function RuleListCard({ query, ruleOptions }: Pick<ExceptionsSummaryProps, "query" | "ruleOptions">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Exceptions by Rule</CardTitle>
      </CardHeader>
      <CardContent>
        {ruleOptions.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">No rule flagged anything in this window.</p>
        ) : (
          <ul className="space-y-1">
            {ruleOptions.map((ruleId) => {
              const active = query.ruleId === ruleId;
              return (
                <li key={ruleId} className="py-1.5 border-b border-border last:border-0">
                  <Link
                    href={exceptionsHref({ ...query, ruleId: active ? undefined : ruleId, page: 1 })}
                    aria-current={active ? "true" : undefined}
                    scroll={false}
                    className={cn(
                      "block truncate text-xs hover:text-foreground",
                      active ? "font-semibold text-foreground" : "text-muted-foreground",
                    )}
                    title={ruleId}
                  >
                    {ruleLabel(ruleId)}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function ExceptionsSummary({ query, window, matching, ruleOptions }: ExceptionsSummaryProps) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
      <ExceptionSeverityCard counts={window.severityCounts} />
      <MatchingCard query={query} window={window} matching={matching} />
      <RuleListCard query={query} ruleOptions={ruleOptions} />
    </div>
  );
}

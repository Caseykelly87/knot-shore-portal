import Link from "next/link";
import { describeAnomaly } from "@/lib/anomaly-format";
import { formatIsoDate } from "@/lib/formatters";
import { ruleLabel } from "@/lib/rule-catalog";
import { flagHref } from "@/lib/triage-query";
import type { TriagedException } from "@/lib/triage-api";
import { StatusBadge } from "@/components/triage/StatusBadge";

/**
 * One page of flags with their triage state, newest first as the API
 * orders them. Each row's link opens the flag; acknowledgement and notes
 * are written as words, not marks alone.
 */
export function TriageTable({ items }: { items: TriagedException[] }) {
  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-card px-4 py-10 text-center text-muted-foreground" data-testid="triage-empty">
        No flags match these filters.
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full text-sm" data-testid="triage-table">
        <caption className="sr-only">Flags with their triage status, newest first</caption>
        <thead className="border-b border-border">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-medium">Flag</th>
            <th scope="col" className="px-4 py-3 text-left font-medium">Severity</th>
            <th scope="col" className="px-4 py-3 text-left font-medium">Status</th>
            <th scope="col" className="px-4 py-3 text-left font-medium">Acknowledged</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Notes</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const key = { date: item.date, storeId: item.store_id, ruleId: item.rule_id };
            const store = item.store_name ?? `Store ${item.store_id}`;
            return (
              <tr key={`${item.date}-${item.store_id}-${item.rule_id}`} className="border-b border-border last:border-b-0 align-top">
                <td className="px-4 py-3">
                  <Link
                    href={flagHref(key)}
                    className="font-medium text-brand-deep-navy underline decoration-brand-sea-glass/60 underline-offset-2 hover:text-brand-kelp-green"
                  >
                    {ruleLabel(item.rule_id)}, {store}, {formatIsoDate(item.date)}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">{describeAnomaly(item)}</p>
                </td>
                <td className="px-4 py-3 capitalize">{item.severity_level}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={item.status} />
                </td>
                <td className="px-4 py-3" data-testid="triage-acknowledged">
                  {item.acknowledged_at ? "Yes" : <span className="text-muted-foreground">Not yet</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {item.note_count}
                  <span className="sr-only"> {item.note_count === 1 ? "note" : "notes"}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

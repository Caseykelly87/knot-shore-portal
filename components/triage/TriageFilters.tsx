import Link from "next/link";
import { RULE_IDS, ruleLabel } from "@/lib/rule-catalog";
import { SEVERITIES } from "@/lib/exceptions-query";
import { STORE_IDS } from "@/lib/generated/chain-ids";
import { TRIAGE_STATUSES, hasTriageFilters, type TriageQuery } from "@/lib/triage-query";

const FIELD = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL = "block text-sm font-medium";

/**
 * The list's filters as a plain GET form: it works without JavaScript,
 * every control has a visible label, and the view lands in the URL as on
 * /exceptions. Applying filters starts again at page 1.
 */
export function TriageFilters({ query }: { query: TriageQuery }) {
  return (
    <form method="get" action="/triage" aria-label="Filter flags" className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-7">
      <div className="space-y-1">
        <label htmlFor="triage-from" className={LABEL}>From</label>
        <input id="triage-from" name="from" type="date" defaultValue={query.dateFrom ?? ""} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor="triage-to" className={LABEL}>To</label>
        <input id="triage-to" name="to" type="date" defaultValue={query.dateTo ?? ""} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor="triage-severity" className={LABEL}>Severity</label>
        <select id="triage-severity" name="severity" defaultValue={query.severity ?? ""} className={FIELD}>
          <option value="">All severities</option>
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="triage-store" className={LABEL}>Store</label>
        <select id="triage-store" name="store" defaultValue={query.storeId !== undefined ? String(query.storeId) : ""} className={FIELD}>
          <option value="">All stores</option>
          {STORE_IDS.map((id) => (
            <option key={id} value={String(id)}>
              Store {id}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="triage-rule" className={LABEL}>Rule</label>
        <select id="triage-rule" name="rule" defaultValue={query.ruleId ?? ""} className={FIELD}>
          <option value="">All rules</option>
          {RULE_IDS.map((rule) => (
            <option key={rule} value={rule}>
              {ruleLabel(rule)}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="triage-status" className={LABEL}>Status</label>
        <select id="triage-status" name="status" defaultValue={query.status ?? ""} className={FIELD}>
          <option value="">All statuses</option>
          {TRIAGE_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end gap-2">
        <button
          type="submit"
          className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          Apply
        </button>
        {hasTriageFilters(query) && (
          <Link href="/triage" className="h-9 rounded-md px-3 py-2 text-sm underline underline-offset-2 hover:text-brand-kelp-green">
            Clear
          </Link>
        )}
      </div>
    </form>
  );
}

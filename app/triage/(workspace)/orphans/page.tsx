import { requireSessionToken } from "@/lib/auth/session";
import { TriageApiError, listOrphans, type TriageOrphans } from "@/lib/triage-api";
import { triageErrorMessage } from "@/lib/triage-messages";
import { formatIsoDate } from "@/lib/formatters";
import { ruleLabel } from "@/lib/rule-catalog";
import { formatTimestamp } from "@/lib/triage-format";
import { StatusBadge } from "@/components/triage/StatusBadge";
import { TriageProblem } from "@/components/triage/TriageProblem";

export const maxDuration = 30;

/**
 * Triage records whose flag the data no longer raises (a rule changed or
 * a date was reloaded). They are kept, with their notes and history, not
 * deleted; this page lists them.
 */
export default async function TriageOrphansPage() {
  const token = await requireSessionToken();
  let data: TriageOrphans | null = null;
  let message: string | null = null;
  try {
    data = await listOrphans(token);
  } catch (err) {
    message =
      err instanceof TriageApiError ? triageErrorMessage(err.code, err.retryAfterSeconds) : triageErrorMessage("error");
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Orphaned triage records</h1>
        <p className="text-muted-foreground">
          Flags that were triaged here but are no longer raised, because a rule changed or a day was loaded again. Their
          records are kept.
        </p>
      </header>
      {message && <TriageProblem message={message} />}
      {data && data.items.length === 0 && (
        <p className="text-muted-foreground" data-testid="triage-no-orphans">
          No orphaned records.
        </p>
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-sm" data-testid="triage-orphans">
            <caption className="sr-only">Triage records whose flag is no longer raised</caption>
            <thead className="border-b border-border">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">Date</th>
                <th scope="col" className="px-4 py-3 text-left font-medium">Store</th>
                <th scope="col" className="px-4 py-3 text-left font-medium">Rule</th>
                <th scope="col" className="px-4 py-3 text-left font-medium">Last status</th>
                <th scope="col" className="px-4 py-3 text-left font-medium">Last changed</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={`${item.flag_date}-${item.store_id}-${item.rule_id}`} className="border-b border-border last:border-b-0">
                  <td className="px-4 py-3">{formatIsoDate(item.flag_date)}</td>
                  <td className="px-4 py-3">Store {item.store_id}</td>
                  <td className="px-4 py-3">{ruleLabel(item.rule_id)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="px-4 py-3">{formatTimestamp(item.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

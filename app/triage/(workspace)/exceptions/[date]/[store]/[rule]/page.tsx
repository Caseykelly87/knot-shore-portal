import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { TriageApiError, getException, type TriagedExceptionDetail } from "@/lib/triage-api";
import { triageErrorMessage } from "@/lib/triage-messages";
import { parseFlagKey } from "@/lib/triage-query";
import { describeAnomaly, formatRuleBand, formatRuleValue, formatSeverityScore } from "@/lib/anomaly-format";
import { formatIsoDate } from "@/lib/formatters";
import { ruleInfo, ruleLabel } from "@/lib/rule-catalog";
import { StatusBadge } from "@/components/triage/StatusBadge";
import { AuditTrail, NotesList } from "@/components/triage/TriageHistory";
import { AcknowledgeForm, NoteForm, StatusForm } from "@/components/triage/TriageForms";
import { TriageProblem } from "@/components/triage/TriageProblem";
import { WorkspaceLine } from "@/components/triage/WorkspaceLine";
import { acknowledgeAction, addNoteAction, changeStatusAction } from "@/app/triage/actions";

export const maxDuration = 30;

interface FlagPageProps {
  params: Promise<{ date: string; store: string; rule: string }>;
}

const SECTION = "space-y-3 rounded-lg border border-border bg-card p-5";

/** One flag: its values, its triage state, the forms that change it, its notes and its history. */
export default async function TriageFlagPage({ params }: FlagPageProps) {
  const { date, store, rule } = await params;
  const key = parseFlagKey(date, store, rule);
  if (!key) notFound();
  const { token, userId } = await requireSession();

  let detail: TriagedExceptionDetail;
  try {
    detail = await getException(token, key);
  } catch (err) {
    if (err instanceof TriageApiError && err.code === "not_found") notFound();
    const message =
      err instanceof TriageApiError ? triageErrorMessage(err.code, err.retryAfterSeconds) : triageErrorMessage("error");
    return (
      <div className="space-y-4">
        <h1 className="font-display text-3xl tracking-tight text-brand-deep-navy">Flag</h1>
        <TriageProblem message={message} />
      </div>
    );
  }

  const { exception: flag, workspace, notes, audit } = detail;
  const canEdit = workspace.role === "analyst";
  const store_ = flag.store_name ?? `Store ${flag.store_id}`;
  const description = ruleInfo(flag.rule_id)?.description;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-sm">
          <Link href="/triage" className="underline underline-offset-2 hover:text-brand-kelp-green">
            Back to the flags
          </Link>
        </p>
        <h1 className="font-display text-3xl tracking-tight text-brand-deep-navy">
          {ruleLabel(flag.rule_id)}, {store_}, {formatIsoDate(flag.date)}
        </h1>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusBadge status={flag.status} />
          <span className="capitalize">Severity: {flag.severity_level}</span>
          <span>{flag.note_count === 1 ? "1 note" : `${flag.note_count} notes`}</span>
        </div>
        <WorkspaceLine workspace={workspace} />
      </header>

      <section aria-labelledby="flag-values" className={SECTION}>
        <h2 id="flag-values" className="text-lg font-semibold">What was flagged</h2>
        <p>{describeAnomaly(flag)}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
          <dt className="text-muted-foreground">Actual</dt>
          <dd className="tabular-nums">{formatRuleValue(flag.rule_id, flag.actual_value)}</dd>
          <dt className="text-muted-foreground">Expected band</dt>
          <dd className="tabular-nums">{formatRuleBand(flag.rule_id, flag.expected_low, flag.expected_high)}</dd>
          <dt className="text-muted-foreground">Distance from band</dt>
          <dd className="tabular-nums">{formatRuleValue(flag.rule_id, flag.distance_from_band)}</dd>
          <dt className="text-muted-foreground">Severity score</dt>
          <dd className="tabular-nums">{formatSeverityScore(flag.severity_score)}</dd>
        </dl>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="flag-status" className={SECTION}>
          <h2 id="flag-status" className="text-lg font-semibold">Status</h2>
          <StatusForm
            action={changeStatusAction.bind(null, key)}
            status={flag.status}
            version={flag.version}
            canEdit={canEdit}
            currentUserId={userId}
          />
        </section>
        <section aria-labelledby="flag-ack" className={SECTION}>
          <h2 id="flag-ack" className="text-lg font-semibold">Acknowledgement</h2>
          <AcknowledgeForm
            action={acknowledgeAction.bind(null, key)}
            acknowledgedBy={flag.acknowledged_by}
            acknowledgedAt={flag.acknowledged_at}
            canEdit={canEdit}
            currentUserId={userId}
          />
        </section>
      </div>

      <section aria-labelledby="flag-notes" className={SECTION}>
        <h2 id="flag-notes" className="text-lg font-semibold">Notes</h2>
        <NotesList notes={notes} currentUserId={userId} />
        {canEdit && <NoteForm action={addNoteAction.bind(null, key)} />}
      </section>

      <section aria-labelledby="flag-history" className={SECTION}>
        <h2 id="flag-history" className="text-lg font-semibold">History</h2>
        <AuditTrail entries={audit} currentUserId={userId} />
      </section>
    </div>
  );
}

"use client";

/**
 * The detail page's three forms. Each posts to a server action the page
 * binds to the flag (app/triage/actions.ts), which calls the API from the
 * portal server; the browser never calls the API. After a change the
 * page is fetched again (router.refresh), since triage pages render per
 * request and nothing is cached.
 */

import { useActionState, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/triage/StatusBadge";
import { NOTE_MAX_LENGTH, TRIAGE_STATUSES, statusLabel } from "@/lib/triage-query";
import { formatTimestamp } from "@/lib/triage-format";
import { personLabel } from "@/lib/triage-people";
import type { ChangeResult } from "@/lib/triage-actions";

const IDLE: ChangeResult = { kind: "idle" };

/** Fetch the page again once an action has changed something. */
function useRefreshOnSuccess(state: ChangeResult) {
  const router = useRouter();
  useEffect(() => {
    if (state.kind === "ok" || state.kind === "stale") router.refresh();
  }, [state, router]);
}

function ErrorLine({ state }: { state: ChangeResult }) {
  if (state.kind !== "error") return null;
  return (
    <p role="alert" className="text-sm text-severity-critical-strong" data-testid="triage-form-error">
      {state.message}
    </p>
  );
}

export function AcknowledgeForm({
  action,
  acknowledgedBy,
  acknowledgedAt,
  canEdit,
  currentUserId,
}: {
  action: () => Promise<ChangeResult>;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  canEdit: boolean;
  /** The signed-in user's id, so their own acknowledgement reads as "you". */
  currentUserId: string | null;
}) {
  const [state, run, pending] = useActionState<ChangeResult>(action, IDLE);
  useRefreshOnSuccess(state);
  const by = state.kind === "ok" ? state.exception.acknowledged_by : acknowledgedBy;
  const at = state.kind === "ok" ? state.exception.acknowledged_at : acknowledgedAt;

  if (by && at) {
    return (
      <p className="text-sm" data-testid="triage-acknowledged-by">
        Acknowledged by {personLabel(by, currentUserId)} on <time dateTime={at}>{formatTimestamp(at)}</time>.
      </p>
    );
  }
  return (
    <form action={run} className="space-y-2">
      <p className="text-sm text-muted-foreground">Not acknowledged yet.</p>
      {canEdit && (
        <Button type="submit" disabled={pending} aria-disabled={pending}>
          {pending ? "Acknowledging" : "Acknowledge"}
        </Button>
      )}
      <ErrorLine state={state} />
    </form>
  );
}

export function StatusForm({
  action,
  status,
  version,
  canEdit,
  currentUserId,
}: {
  action: (previous: ChangeResult, form: FormData) => Promise<ChangeResult>;
  status: string;
  version: number;
  canEdit: boolean;
  /** The signed-in user's id, so a change of their own reads as "you". */
  currentUserId: string | null;
}) {
  const [state, run, pending] = useActionState(action, IDLE);
  useRefreshOnSuccess(state);
  const selectId = useId();
  // After a stale answer the form carries the version the API reported, so
  // choosing again applies to the state now shown.
  const current = state.kind === "stale" ? state.current : state.kind === "ok" ? state.exception : null;
  const shownStatus = current?.status ?? status;
  const versionToSend = current?.version ?? version;

  return (
    <form action={run} className="space-y-3">
      <p className="flex items-center gap-2 text-sm">
        Status now: <StatusBadge status={shownStatus} />
      </p>
      {state.kind === "stale" && (
        <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="triage-stale">
          <p className="font-medium">{state.message}</p>
          <p>
            It is now {statusLabel(state.current.status)}
            {state.current.updated_by ? `, set by ${personLabel(state.current.updated_by, currentUserId)}` : ""}
            {state.current.updated_at ? ` on ${formatTimestamp(state.current.updated_at)}` : ""}. Choose again to change
            it from there.
          </p>
        </div>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="version" value={versionToSend} />
          <div className="space-y-1">
            <label htmlFor={selectId} className="block text-sm font-medium">
              New status
            </label>
            <select
              id={selectId}
              name="status"
              key={`${shownStatus}-${versionToSend}`}
              defaultValue={shownStatus}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {TRIAGE_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={pending} aria-disabled={pending}>
            {pending ? "Saving" : "Save status"}
          </Button>
        </div>
      )}
      {state.kind === "ok" && (
        <p role="status" className="text-sm text-brand-kelp-green">
          Saved.
        </p>
      )}
      <ErrorLine state={state} />
    </form>
  );
}

export function NoteForm({
  action,
}: {
  action: (previous: ChangeResult, form: FormData) => Promise<ChangeResult>;
}) {
  // Controlled, so a refused note stays in the box; it is cleared only once saved.
  const [text, setText] = useState("");
  const [state, run, pending] = useActionState(async (previous: ChangeResult, form: FormData) => {
    const result = await action(previous, form);
    if (result.kind === "ok") setText("");
    return result;
  }, IDLE);
  useRefreshOnSuccess(state);
  const fieldId = useId();
  const countId = useId();

  return (
    <form action={run} className="space-y-2">
      <label htmlFor={fieldId} className="block text-sm font-medium">
        Add a note
      </label>
      <textarea
        id={fieldId}
        name="body"
        required
        maxLength={NOTE_MAX_LENGTH}
        rows={4}
        value={text}
        aria-describedby={countId}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-md border border-input bg-background p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p id={countId} className="text-xs text-muted-foreground">
        {text.length} of {NOTE_MAX_LENGTH} characters. Notes cannot be changed or deleted.
      </p>
      <Button type="submit" disabled={pending} aria-disabled={pending}>
        {pending ? "Adding" : "Add note"}
      </Button>
      {state.kind === "ok" && (
        <p role="status" className="text-sm text-brand-kelp-green">
          Note added.
        </p>
      )}
      <ErrorLine state={state} />
    </form>
  );
}

import type { TriageAuditEntry, TriageNote } from "@/lib/triage-api";
import { describeAuditEntry, formatTimestamp } from "@/lib/triage-format";
import { personLabel } from "@/lib/triage-people";

/**
 * The flag's notes, oldest first as the API sends them. Notes cannot be
 * changed or deleted. Authors show as labels (lib/triage-people.ts), never
 * as their user ids.
 */
export function NotesList({ notes, currentUserId }: { notes: TriageNote[]; currentUserId: string | null }) {
  if (notes.length === 0) {
    return <p className="text-sm text-muted-foreground" data-testid="triage-no-notes">No notes yet.</p>;
  }
  return (
    <ol className="space-y-3" data-testid="triage-notes">
      {notes.map((note) => (
        <li key={note.note_id} className="rounded-md border border-border bg-background p-3">
          <p className="whitespace-pre-wrap break-words text-sm">{note.body}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {personLabel(note.author_id, currentUserId, { capital: true })}, <time dateTime={note.created_at}>{formatTimestamp(note.created_at)}</time>
          </p>
        </li>
      ))}
    </ol>
  );
}

/** Every change to the flag's triage state, as the database recorded it, with who made it as a label. */
export function AuditTrail({ entries, currentUserId }: { entries: TriageAuditEntry[]; currentUserId: string | null }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground" data-testid="triage-no-audit">Nothing has changed yet.</p>;
  }
  return (
    <ol className="space-y-2 text-sm" data-testid="triage-audit">
      {entries.map((entry) => (
        <li key={entry.audit_id} className="flex flex-wrap gap-x-2">
          <time dateTime={entry.occurred_at} className="text-muted-foreground">
            {formatTimestamp(entry.occurred_at)}
          </time>
          <span>{describeAuditEntry(entry)}</span>
          <span className="text-muted-foreground">by {personLabel(entry.actor_id, currentUserId)}</span>
        </li>
      ))}
    </ol>
  );
}

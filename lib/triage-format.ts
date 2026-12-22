/**
 * Display helpers for triage: timestamps and audit entries. Pure.
 */

import { statusLabel } from "@/lib/triage-query";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** An ISO time as its date and 24 hour clock time in UTC, such as "Dec 20, 2026, 09:05" with UTC after it. Always UTC, so the server's zone cannot move it. */
export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

interface AuditLike {
  action: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
}

/** One line for an audit entry. */
export function describeAuditEntry(entry: AuditLike): string {
  switch (entry.action) {
    case "created":
      return "Triage record created";
    case "acknowledged":
      return "Acknowledged";
    case "status_changed": {
      const from = entry.old_value?.status;
      const to = entry.new_value?.status;
      if (typeof from === "string" && typeof to === "string") {
        return `Status changed from ${statusLabel(from)} to ${statusLabel(to)}`;
      }
      return typeof to === "string" ? `Status changed to ${statusLabel(to)}` : "Status changed";
    }
    case "note_added":
      return "Note added";
    default:
      return entry.action;
  }
}

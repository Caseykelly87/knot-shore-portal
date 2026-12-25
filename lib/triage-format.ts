/**
 * Display helpers for triage: timestamps and audit entries. Pure.
 */

import { statusLabel } from "@/lib/triage-query";

const CENTRAL = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

/**
 * An ISO time in Central time, the zone the rest of the portal uses, such
 * as "Dec 20, 2026, 3:05 AM CST" (CDT in summer). The zone is named, so
 * the server's own zone cannot move it.
 */
export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return CENTRAL.format(d);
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

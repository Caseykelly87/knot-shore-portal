/**
 * Fails when the production dependencies have a high or critical
 * advisory that audit-allowlist.json does not list with a reason, or when
 * the list names an advisory the audit no longer reports (a fixed one
 * must leave the list, so the list stays the reviewed set).
 *
 *   pnpm audit --prod --json | pnpm tsx scripts/check-audit.ts
 *
 * pnpm audit exits non-zero whenever it finds anything, so CI pipes its
 * JSON here and lets this script decide.
 */

import { readFileSync } from "node:fs";

export interface AuditReport {
  advisories?: Record<string, { github_advisory_id: string; module_name: string; severity: string; title: string }>;
}

export interface Allowlist {
  advisories: Array<{ id: string; package: string; severity: string; reason: string }>;
}

const BLOCKING = new Set(["high", "critical"]);

export function reviewAudit(report: AuditReport, allowlist: Allowlist): { unlisted: string[]; stale: string[] } {
  const listed = new Set(allowlist.advisories.filter((a) => a.reason.trim().length > 0).map((a) => a.id));
  const found = Object.values(report.advisories ?? {}).filter((a) => BLOCKING.has(a.severity));
  const foundIds = new Set(found.map((a) => a.github_advisory_id));
  const unlisted = Array.from(
    new Set(
      found
        .filter((a) => !listed.has(a.github_advisory_id))
        .map((a) => `${a.severity} ${a.github_advisory_id} ${a.module_name}: ${a.title}`),
    ),
  ).sort();
  const stale = allowlist.advisories.filter((a) => !foundIds.has(a.id)).map((a) => `${a.id} ${a.package}`);
  return { unlisted, stale };
}

function main(): void {
  const report = JSON.parse(readFileSync(0, "utf8")) as AuditReport;
  const allowlist = JSON.parse(readFileSync("audit-allowlist.json", "utf8")) as Allowlist;
  const { unlisted, stale } = reviewAudit(report, allowlist);
  for (const line of unlisted) console.error(`not reviewed: ${line}`);
  for (const line of stale) console.error(`no longer reported, remove from audit-allowlist.json: ${line}`);
  const blocking = Object.values(report.advisories ?? {}).filter((a) => BLOCKING.has(a.severity)).length;
  console.log(`${blocking} high or critical advisory entries, ${allowlist.advisories.length} reviewed`);
  if (unlisted.length > 0 || stale.length > 0) process.exit(1);
}

if (process.argv[1] && /check-audit\.ts$/.test(process.argv[1])) main();

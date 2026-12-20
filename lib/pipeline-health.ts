/**
 * What the pipeline page says about the API's /health/pipeline answer:
 * the checks at the top of the page and the wording of each run. Pure
 * functions of the answer, so the page and its tests agree.
 *
 * Times are shown in America/Chicago, the zone the business dates and the
 * freshness target are kept in.
 */

import type { DbtBuildPayload, PipelineHealthPayload, PipelineRunPayload } from "@/lib/api-types";
import { BLANK_MARK, formatCount, formatIsoDate } from "@/lib/formatters";

export type CheckTone = "ok" | "warn" | "bad" | "info";

export interface PipelineCheck {
  /** What is checked, as a short label. */
  label: string;
  tone: CheckTone;
  /** One plain sentence on what the answer shows. */
  text: string;
}

const CHICAGO_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

/** "Dec 18, 4:07 AM CST" for an ISO instant. */
export function formatChicagoTime(iso: string): string {
  return CHICAGO_TIME.format(new Date(iso));
}

/** "6.6 s", "1 min 12 s"; "still running" while unfinished. */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "still running";
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

const TRIGGERS: Record<string, string> = {
  "cloud-scheduler": "Daily schedule",
  "github-schedule": "Backup schedule",
  manual: "Started by hand",
  "compose-rehearsal": "Local rehearsal",
};

/** What started a run, in words; the platform's own value when it is new to the portal. */
export function triggerLabel(trigger: string | null): string {
  if (trigger === null) return "Not recorded";
  return TRIGGERS[trigger] ?? trigger;
}

/** The dates a run loaded: "Dec 17, 2026", "Dec 15, 2026 to Dec 17, 2026", or what happened instead. */
export function datesLoaded(run: PipelineRunPayload): string {
  const from = run.business_date_from;
  const to = run.business_date_to;
  if (from && to) return from === to ? formatIsoDate(from) : `${formatIsoDate(from)} to ${formatIsoDate(to)}`;
  if (run.status === "running") return "Loading";
  if (run.status === "failed") return "None";
  return "None new";
}

/** "26 / 260 / 1", or the blank mark when the run recorded no counts. */
export function rowsWritten(run: PipelineRunPayload): string {
  const counts = [run.rows_store, run.rows_department, run.rows_flags];
  if (counts.every((n) => n === null)) return BLANK_MARK;
  return counts.map((n) => (n === null ? BLANK_MARK : formatCount(n))).join(" / ");
}

/** "1 row", "3 rows": a count with its noun. */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${formatCount(n)} ${n === 1 ? one : many}`;
}

function freshnessCheck(h: PipelineHealthPayload): PipelineCheck {
  const label = "Data freshness";
  if (h.data_through === null) {
    return { label, tone: "bad", text: "The database holds no grocery data yet." };
  }
  const through = formatIsoDate(h.data_through);
  const target = formatIsoDate(h.target_data_through);
  if (h.on_target) {
    return { label, tone: "ok", text: `The data reaches ${through}, the date it should reach now.` };
  }
  return {
    label,
    tone: h.stale ? "bad" : "warn",
    text: `The data reaches ${through}; it should reach ${target} by now.`,
  };
}

function latestRunCheck(h: PipelineHealthPayload): PipelineCheck {
  const label = "Latest run";
  const run = h.runs[0];
  if (!run) return { label, tone: "warn", text: "The run log has no runs." };
  const when = formatChicagoTime(run.started_at);
  if (run.status === "running") {
    return { label, tone: "info", text: `Run ${run.run_id} started ${when} and has not finished yet.` };
  }
  if (run.status === "failed") {
    return { label, tone: "bad", text: `Run ${run.run_id}, started ${when}, failed.` };
  }
  return {
    label,
    tone: "ok",
    text: `Run ${run.run_id}, started ${when}, ${run.status} in ${formatDuration(run.duration_seconds)}.`,
  };
}

function failuresCheck(h: PipelineHealthPayload): PipelineCheck {
  const label = "Failures";
  const totals = h.run_totals;
  if (!totals) return { label, tone: "warn", text: "The run log could not be read." };
  if (totals.failed_since_last_success > 0) {
    return {
      label,
      tone: "bad",
      text: `${plural(totals.failed_since_last_success, "run has", "runs have")} failed since the last success.`,
    };
  }
  const since = totals.first_started_at ? ` since ${formatChicagoTime(totals.first_started_at)}` : "";
  return {
    label,
    tone: totals.failed > 0 ? "info" : "ok",
    text: `${plural(totals.failed, "failed run")} of ${plural(totals.runs, "run")} recorded${since}; none since the last success.`,
  };
}

function martsCheck(h: PipelineHealthPayload): PipelineCheck {
  const label = "dbt marts";
  const marts = h.marts ?? [];
  if (marts.length === 0) return { label, tone: "warn", text: "No mart was reported." };
  const unreadable = marts.filter((m) => !m.readable);
  const behind = marts.filter((m) => m.readable && !m.current);
  if (unreadable.length > 0) {
    return {
      label,
      tone: "bad",
      text: `${plural(unreadable.length, "mart")} cannot be read: ${unreadable.map((m) => m.name).join(", ")}.`,
    };
  }
  if (behind.length > 0) {
    return {
      label,
      tone: "warn",
      text: `${plural(behind.length, "mart is", "marts are")} behind the latest load, so those summaries are computed from the landing tables until the next build.`,
    };
  }
  return {
    label,
    tone: "ok",
    text: `All ${formatCount(marts.length)} marts the summaries read cover the latest load.`,
  };
}

/**
 * The recorded dbt builds, or null when the API has none to give: in file
 * mode, on a database the ETL has not yet migrated to revision 0007, or
 * from an API older than the field (it is missing then, not null).
 */
export function dbtBuilds(h: PipelineHealthPayload): DbtBuildPayload[] | null {
  return h.dbt_builds ?? null;
}

/** "71 passed, 3 failed, 5 skipped": the non-zero test counts of a build, in this order. */
export function testCounts(b: DbtBuildPayload): string {
  const parts: [number, string][] = [
    [b.tests_pass, "passed"],
    [b.tests_warn, "warned"],
    [b.tests_fail, "failed"],
    [b.tests_error, "errored"],
    [b.tests_skipped, "skipped"],
  ];
  const shown = parts.filter(([n]) => n > 0).map(([n, word]) => `${formatCount(n)} ${word}`);
  return shown.length > 0 ? shown.join(", ") : "No tests";
}

function dbtTestsCheck(h: PipelineHealthPayload): PipelineCheck {
  const label = "dbt tests";
  const builds = dbtBuilds(h);
  if (builds === null) {
    return { label, tone: "info", text: "The API does not report dbt test results from this database yet." };
  }
  const latest = builds[0];
  if (!latest) return { label, tone: "info", text: "No dbt build has been recorded yet." };
  const when = formatChicagoTime(latest.finished_at);
  const broken = latest.tests_fail + latest.tests_error;
  if (broken > 0) {
    return {
      label,
      tone: "bad",
      text: `The latest build, finished ${when}, had ${plural(broken, "test")} fail or error; they are listed under dbt tests below.`,
    };
  }
  if (latest.status === "failed") {
    return {
      label,
      tone: "bad",
      text: `The latest build, finished ${when}, failed with ${plural(latest.models_error, "model")} in error.`,
    };
  }
  if (latest.tests_warn > 0) {
    return {
      label,
      tone: "warn",
      text: `The latest build, finished ${when}, passed with ${plural(latest.tests_warn, "warning")}.`,
    };
  }
  return {
    label,
    tone: "ok",
    text: `The latest build, finished ${when}, passed all ${plural(latest.tests_pass, "test")}.`,
  };
}

/** The checks at the top of the page, in reading order. */
export function pipelineChecks(h: PipelineHealthPayload): PipelineCheck[] {
  if (h.source !== "database") {
    return [
      {
        label: "Source",
        tone: "warn",
        text: "The API is serving its bundled files instead of its database, so there is no run log to read.",
      },
    ];
  }
  return [freshnessCheck(h), latestRunCheck(h), failuresCheck(h), martsCheck(h), dbtTestsCheck(h)];
}

import { fetchPipelinePage } from "@/lib/pipeline-health-data";
import {
  datesLoaded,
  formatChicagoTime,
  formatDuration,
  pipelineChecks,
  rowsWritten,
  triggerLabel,
  type CheckTone,
} from "@/lib/pipeline-health";
import { FALLBACK_RETRY_SECONDS } from "@/lib/api-mode";
import { formatCount, formatIsoDate } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import type { PipelineHealthPayload } from "@/lib/api-types";

// The answer may be five minutes old (PIPELINE_PAGE_SECONDS in
// lib/pipeline-health-data.ts; Next needs a literal here). The page is
// not among the prerendered data pages the build check reads: it never
// shows fixture data, so a build made while the API sleeps publishes a
// page that says the API did not answer, and the next visit after five
// minutes renders it again.
export const revalidate = 300;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

export const metadata = {
  title: "Pipeline health | Knot Shore Portal",
  description:
    "The daily pipeline's recent runs, how current its data is, the dbt marts' last builds and the row counts of the tables the API reads.",
};

const PLATFORM_ACTIONS = "https://github.com/Caseykelly87/knot-shore-platform/actions/workflows/daily-pipeline.yml";

const TONE_STYLES: Record<CheckTone, string> = {
  ok: "border-emerald-500/50 bg-emerald-500/5",
  info: "border-sky-500/50 bg-sky-500/5",
  warn: "border-amber-500/60 bg-amber-500/10",
  bad: "border-red-500/60 bg-red-500/10",
};

const TONE_WORDS: Record<CheckTone, string> = {
  ok: "OK",
  info: "Note",
  warn: "Attention",
  bad: "Problem",
};

const th = "py-2 pr-4 font-medium";
const td = "py-2 pr-4";

function Notice({ children, testId }: { children: React.ReactNode; testId: string }) {
  return (
    <p
      role="status"
      data-testid={testId}
      className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      {children}
    </p>
  );
}

function Checks({ health }: { health: PipelineHealthPayload }) {
  return (
    <section aria-labelledby="checks" className="space-y-3">
      <h2 id="checks" className="sr-only">
        Checks
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {pipelineChecks(health).map((check) => (
          <li
            key={check.label}
            data-testid="pipeline-check"
            data-tone={check.tone}
            className={cn("rounded-lg border p-4 space-y-1", TONE_STYLES[check.tone])}
          >
            <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
              {check.label}
              <span className="ml-2 normal-case tracking-normal">{TONE_WORDS[check.tone]}</span>
            </p>
            <p className="text-sm">{check.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Runs({ health }: { health: PipelineHealthPayload }) {
  if (health.runs.length === 0) return null;
  return (
    <section aria-labelledby="runs" className="space-y-3">
      <h2 id="runs" className="text-2xl font-semibold tracking-tight">
        Recent runs
      </h2>
      <p className="text-sm text-muted-foreground">
        The newest {formatCount(health.runs.length)} rows of the ETL&apos;s run log, newest first. A
        run that finds every date already loaded writes no rows. Rows are store, department and flag
        rows written. Times are Central.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="runs-table">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className={th}>Run</th>
              <th className={th}>Started</th>
              <th className={th}>Started by</th>
              <th className={th}>Status</th>
              <th className={th}>Dates loaded</th>
              <th className={th}>Rows</th>
              <th className={th}>Took</th>
              <th className={th}>Macro refresh</th>
            </tr>
          </thead>
          <tbody>
            {health.runs.map((run) => (
              <tr key={run.run_id} className="border-b border-border/50 align-top">
                <td className={cn(td, "tabular-nums")}>{run.run_id}</td>
                <td className={cn(td, "whitespace-nowrap")}>{formatChicagoTime(run.started_at)}</td>
                <td className={td}>{triggerLabel(run.trigger)}</td>
                <td className={cn(td, run.status === "failed" && "font-semibold text-red-700")}>{run.status}</td>
                <td className={td}>{datesLoaded(run)}</td>
                <td className={cn(td, "tabular-nums whitespace-nowrap")}>{rowsWritten(run)}</td>
                <td className={cn(td, "tabular-nums whitespace-nowrap")}>{formatDuration(run.duration_seconds)}</td>
                <td className={td}>{run.macro_status ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Marts({ health }: { health: PipelineHealthPayload }) {
  if (!health.marts) return null;
  return (
    <section aria-labelledby="marts" className="space-y-3">
      <h2 id="marts" className="text-2xl font-semibold tracking-tight">
        dbt marts
      </h2>
      <p className="text-sm text-muted-foreground">
        The marts the summaries read. A mart is current when its last build read the latest load;
        until then its summaries are computed from the landing tables. The build time is written as
        the model builds, before dbt runs its tests, so it says when a mart was built, not that its
        tests passed.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="marts-table">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className={th}>Mart</th>
              <th className={th}>Current</th>
              <th className={th}>Data through</th>
              <th className={th}>Built from run</th>
              <th className={th}>Built</th>
            </tr>
          </thead>
          <tbody>
            {health.marts.map((mart) => (
              <tr key={mart.name} className="border-b border-border/50 align-top">
                <td className={cn(td, "font-mono text-xs")}>{mart.name}</td>
                <td className={td}>{!mart.readable ? "Cannot be read" : mart.current ? "Yes" : "No"}</td>
                <td className={td}>{mart.data_through ? formatIsoDate(mart.data_through) : "–"}</td>
                <td className={cn(td, "tabular-nums")}>{mart.source_load_id ?? "–"}</td>
                <td className={cn(td, "whitespace-nowrap")}>
                  {mart.built_at ? formatChicagoTime(mart.built_at) : "Not recorded"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Tables({ health }: { health: PipelineHealthPayload }) {
  if (!health.tables) return null;
  return (
    <section aria-labelledby="tables" className="space-y-3">
      <h2 id="tables" className="text-2xl font-semibold tracking-tight">
        Row counts
      </h2>
      <p className="text-sm text-muted-foreground">
        Every landing table and mart the API reads, counted when this answer was read.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="tables-table">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className={th}>Table</th>
              <th className={th}>Layer</th>
              <th className={cn(th, "text-right")}>Rows</th>
            </tr>
          </thead>
          <tbody>
            {health.tables.map((t) => (
              <tr key={t.table} className="border-b border-border/50">
                <td className={cn(td, "font-mono text-xs")}>{t.table}</td>
                <td className={td}>{t.layer}</td>
                <td className={cn(td, "text-right tabular-nums")}>
                  {t.rows === null ? "Cannot be read" : formatCount(t.rows)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DbtTests() {
  return (
    <section aria-labelledby="dbt-tests" className="space-y-2">
      <h2 id="dbt-tests" className="text-2xl font-semibold tracking-tight">
        dbt tests
      </h2>
      <p className="text-sm" data-testid="dbt-tests-note">
        dbt runs its tests in every build, but their results are not stored where the API can read
        them, so this page does not show them. The daily job&apos;s summary on{" "}
        <a href={PLATFORM_ACTIONS} target="_blank" rel="noreferrer" className="underline hover:text-foreground">
          GitHub Actions
        </a>{" "}
        lists each build&apos;s pass, warn and error counts.
      </p>
    </section>
  );
}

export default async function PipelinePage() {
  const data = await fetchPipelinePage();
  const retryMinutes = FALLBACK_RETRY_SECONDS / 60;

  return (
    <article className="mx-auto max-w-5xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Pipeline health</h1>
        <p className="text-lg text-muted-foreground">
          What the daily pipeline has done and how current its data is, read from the API&apos;s run
          log and database. The answer on this page is at most five minutes old.
        </p>
        {data.kind === "live" && (
          <p className="text-sm text-muted-foreground" data-testid="pipeline-read-at">
            Read {formatChicagoTime(data.health.as_of)}
            {data.health.chain_id ? ` · chain ${data.health.chain_id}` : ""}
          </p>
        )}
      </header>

      {data.kind === "demo" && (
        <Notice testId="pipeline-demo">
          Demo mode: this page reads the live pipeline through the API, and demo mode has no API, so
          there is no run log to show.
        </Notice>
      )}

      {data.kind === "unavailable" && (
        <Notice testId="pipeline-unavailable">
          The API did not answer when this page was rendered, so the pipeline&apos;s state is unknown
          here, not healthy or failed. The page is rendered again on the first visit after{" "}
          {retryMinutes} minutes.
        </Notice>
      )}

      {data.kind === "live" && (
        <>
          <Checks health={data.health} />
          <Runs health={data.health} />
          <Marts health={data.health} />
          <Tables health={data.health} />
          <DbtTests />
        </>
      )}
    </article>
  );
}

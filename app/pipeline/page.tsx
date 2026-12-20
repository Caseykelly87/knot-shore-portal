import { fetchPipelinePage } from "@/lib/pipeline-health-data";
import {
  datesLoaded,
  dbtBuilds,
  formatChicagoTime,
  formatDuration,
  plural,
  pipelineChecks,
  rowsWritten,
  testCounts,
  triggerLabel,
  type CheckTone,
} from "@/lib/pipeline-health";
import { FALLBACK_RETRY_SECONDS } from "@/lib/api-mode";
import { BLANK_MARK, formatCount, formatIsoDate } from "@/lib/formatters";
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
    "The daily pipeline's recent runs, how current its data is, the dbt marts' last builds, the dbt test results and the row counts of the tables the API reads.",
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
                <td className={td}>{run.macro_status ?? BLANK_MARK}</td>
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
                <td className={td}>{mart.data_through ? formatIsoDate(mart.data_through) : BLANK_MARK}</td>
                <td className={cn(td, "tabular-nums")}>{mart.source_load_id ?? BLANK_MARK}</td>
                <td className={cn(td, "whitespace-nowrap")}>
                  {mart.built_at ? formatChicagoTime(mart.built_at) : "Rebuilt on every build"}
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

function DbtTests({ health }: { health: PipelineHealthPayload }) {
  // The bundled files have no warehouse, so there is nothing to say about its tests.
  if (health.source !== "database") return null;
  const builds = dbtBuilds(health);
  if (builds === null) {
    return (
      <section aria-labelledby="dbt-tests" className="space-y-2">
        <h2 id="dbt-tests" className="text-2xl font-semibold tracking-tight">
          dbt tests
        </h2>
        <p className="text-sm" data-testid="dbt-tests-note">
          The API does not report dbt test results from this database yet. Until it does, the daily
          job&apos;s summary on{" "}
          <a href={PLATFORM_ACTIONS} target="_blank" rel="noreferrer" className="underline hover:text-foreground">
            GitHub Actions
          </a>{" "}
          lists each build&apos;s pass, warn and error counts.
        </p>
      </section>
    );
  }
  const problems = health.dbt_problems ?? [];
  return (
    <section aria-labelledby="dbt-tests" className="space-y-3">
      <h2 id="dbt-tests" className="text-2xl font-semibold tracking-tight">
        dbt tests
      </h2>
      <p className="text-sm text-muted-foreground">
        Every dbt build of the daily job runs the warehouse&apos;s tests, and the ETL records each
        build&apos;s results after it finishes. dbt skips the models that depend on a test that
        failed, so a failed test leaves those marts on their earlier build. Times are Central.
      </p>
      {builds.length === 0 ? (
        <p className="text-sm" data-testid="dbt-builds-empty">
          No dbt build has been recorded yet.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="dbt-builds-table">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className={th}>Finished</th>
                <th className={th}>Status</th>
                <th className={th}>Built from run</th>
                <th className={th}>Tests</th>
                <th className={th}>Models</th>
              </tr>
            </thead>
            <tbody>
              {builds.map((b) => (
                <tr key={b.build_id} className="border-b border-border/50 align-top">
                  <td className={cn(td, "whitespace-nowrap")}>{formatChicagoTime(b.finished_at)}</td>
                  <td className={cn(td, b.status === "failed" && "font-semibold text-red-700")}>{b.status}</td>
                  <td className={cn(td, "tabular-nums")}>{b.load_id ?? BLANK_MARK}</td>
                  <td className={td}>{testCounts(b)}</td>
                  <td className={cn(td, "tabular-nums whitespace-nowrap")}>
                    {formatCount(b.models_ok)} built
                    {b.models_error > 0 ? `, ${formatCount(b.models_error)} in error` : ""}
                    {b.models_skipped > 0 ? `, ${formatCount(b.models_skipped)} skipped` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {builds.length > 0 && problems.length === 0 && (
        <p className="text-sm" data-testid="dbt-problems-none">
          Every test of the latest build passed.
        </p>
      )}
      {problems.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-lg font-semibold">Tests that did not pass in the latest build</h3>
          <ul className="space-y-1 text-sm" data-testid="dbt-problems">
            {problems.map((p) => (
              <li key={`${p.status}-${p.test_name}-${p.model ?? ""}`}>
                <span className={cn("font-semibold", p.status === "warn" ? "text-amber-800" : "text-red-700")}>
                  {p.status === "warn" ? "Warned" : p.status === "fail" ? "Failed" : "Error"}
                </span>{" "}
                <span className="font-mono text-xs">{p.test_name}</span>
                {p.model ? ` on ${p.model}` : ""}
                {p.failures !== null && p.failures > 0 ? ` (${plural(p.failures, "row")})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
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
          <DbtTests health={data.health} />
        </>
      )}
    </article>
  );
}

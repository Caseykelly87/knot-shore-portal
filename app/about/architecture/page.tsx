import { MermaidDiagram } from "@/components/about/MermaidDiagram";
import Link from "next/link";
import { countWord } from "@/lib/formatters";
import {
  API_BUNDLED_CHAIN,
  BACKUP_SCHEDULE_UTC,
  DAILY_DISPATCH_UTC,
  ETL_CANONICAL_CHAIN,
  FAILED_RUN_ISSUE_TITLE,
  ETL_MIGRATIONS,
} from "@/lib/about/platform-facts";

export const metadata = {
  title: "Architecture: Knot Shore Portal",
  description: "How the Knot Shore Grocery platform fits together, what it optimizes for and what it does not.",
};

const PLATFORM_FLOW_DIAGRAM = `
graph LR
  subgraph Sim["Simulation engine"]
    SE[knot-shore-grocery-simulation-engine]
    SE_OUT[CSV files<br/>daily/YYYY/MM/DD/]
    SE --> SE_OUT
  end

  subgraph ETL["ETL"]
    ETL_R[economic-data-etl]
    ETL_OUT[Canonical files<br/>data/processed/canonical/]
    ETL_DB[(Postgres on Neon<br/>grocery.* landing, dbt marts)]
    ETL_R --> ETL_OUT
    ETL_R --> ETL_DB
  end

  subgraph API["API"]
    API_R[economic-data-api]
    API_FX[app/fixtures/<br/>copies of the canonical,<br/>served if the database is down]
    API_R --> API_FX
  end

  subgraph Portal["Portal"]
    PORTAL[knot-shore-portal]
    PORTAL_FX[fixtures/api-snapshots/<br/>captured summary responses]
    PORTAL --> PORTAL_FX
  end

  SE_OUT -.ingest.-> ETL_R
  ETL_OUT -.copy.-> API_FX
  ETL_DB -.read.-> API_R
  API_R -.serve.-> PORTAL
  API_R -.capture.-> PORTAL_FX
`;

const code = "bg-muted px-1 rounded";

export default function ArchitecturePage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / Architecture
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Architecture</h1>
        <p className="text-lg text-muted-foreground">
          How the five repositories fit together, what the design optimizes for and what it
          deliberately leaves out.
        </p>
      </header>

      <section className="space-y-4" id="overview">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p>
          The platform is built for operations leads and regional managers at a small grocery
          chain whose stores sit in suburban, urban and value trade areas, and which opens new
          stores over time. Their questions
          are which stores are ahead of or behind the comparison period, how this period
          compares with the same months last year, which store and department carry the most
          serious exceptions, and which flags matter. Finance and category management use the
          same pages for cross-store comparison.
        </p>
        <p>
          The dashboard&apos;s KPI cards give totals for the data window with deltas against the
          previous three months and the same months a year earlier; the exceptions page triages
          the flags by severity and rule; store and department drilldowns answer the follow-up
          question. Four repositories form the pipeline (sim engine, ETL, API, portal) and a
          fifth runs them together. They communicate through files, a database and HTTP: CSV
          from the sim, rows in Postgres plus parquet and one JSON report from the ETL, JSON
          over HTTP from the API, and the API&apos;s summary responses captured as JSON in the
          portal for offline mode. The public site runs a daily, database-backed
          version of the same pipeline (see{" "}
          <a href="#live-pipeline" className="underline hover:text-foreground">
            The live pipeline
          </a>
          ).
        </p>
      </section>

      <section className="space-y-4" id="optimizes-for">
        <h2 className="text-2xl font-semibold tracking-tight">What this architecture optimizes for</h2>
        <ol className="list-decimal list-outside ml-5 space-y-3">
          <li>
            <strong>Explainability.</strong> Every flag names the rule that raised it and
            carries the value and band edges it was judged on. Detection is rules with thresholds
            in a config file, derived by a script anyone can rerun. Each canonical file traces to
            a sim seed and date range.
          </li>
          <li>
            <strong>Reproducible data.</strong> The same seed gives byte-identical sim output on
            any operating system, and the same sim output and pinned dependencies give
            byte-identical canonical files. See{" "}
            <Link
              href="/about/decisions#keyed-random-streams-per-seed-date-stage-and-store"
              className="underline hover:text-foreground"
            >
              Keyed random streams per seed, date, stage and store
            </Link>
            .
          </li>
          <li>
            <strong>A demo that needs no infrastructure.</strong> The portal runs against
            bundled fixtures or against a live API with no code change. See{" "}
            <Link
              href="/about/decisions#two-mode-demo-as-first-class"
              className="underline hover:text-foreground"
            >
              Two-mode demo as first-class
            </Link>
            .
          </li>
          <li>
            <strong>One-way contracts.</strong> Data flows sim to ETL to API to portal. No repo
            imports another; where a value is copied across a boundary (rule ids, column lists,
            file hashes), a test pins the copy.
          </li>
        </ol>
      </section>

      <section className="space-y-4" id="does-not-optimize-for">
        <h2 className="text-2xl font-semibold tracking-tight">What it does not optimize for</h2>
        <ol className="list-decimal list-outside ml-5 space-y-3">
          <li>
            <strong>Throughput.</strong> The API runs as one small Cloud Run instance with a
            pool of two connections against a Neon free tier. A summary is one statement
            against a precomputed mart and its result is cached per pipeline run, which is
            enough for this audience and would not survive sustained concurrent load. After
            an idle spell the API and the database both start from zero, so the first request
            can take several seconds; the portal&apos;s cached pages hide that from visitors.
          </li>
          <li>
            <strong>Real time.</strong> Daily batch only; no streaming path.
          </li>
          <li>
            <strong>Multi-tenancy.</strong> The analytics have no authentication and no per-user
            state; a production deployment would put auth in front of the services. Signed-in
            exception triage at <code className="bg-muted px-1 rounded">/triage</code> is the one
            exception, with its own workspaces.
          </li>
          <li>
            <strong>Write paths.</strong> Every public endpoint is GET and the public pages have
            no forms; the only writes are signed-in triage changes.
          </li>
          <li>
            <strong>Detection accuracy on real data.</strong> The detection thresholds are fitted
            to the sim&apos;s own clean store-days, and only the department rules can be scored.
          </li>
        </ol>
        <p>
          What it would take to support each is on the{" "}
          <Link href="/about/operations" className="underline hover:text-foreground">
            Operations
          </Link>{" "}
          page.
        </p>
      </section>

      <section className="space-y-4" id="data-flow">
        <h2 className="text-2xl font-semibold tracking-tight">Data flow</h2>
        <MermaidDiagram
          source={PLATFORM_FLOW_DIAGRAM}
          id="platform-flow"
          title="Data flow across the platform: sim engine, ETL, API, portal"
        />
        <p>
          The grocery rows are in Postgres, loaded by the ETL and read by the API. The
          canonical files are the frozen 2024 to 2025 reference, and there are two of them,
          for two chains: the ETL&apos;s{" "}
          <code className={code}>data/processed/canonical/</code> holds the{" "}
          <code className={code}>{ETL_CANONICAL_CHAIN}</code> chain, its regression baseline,
          and the API&apos;s <code className={code}>app/fixtures/</code> holds{" "}
          <code className={code}>{API_BUNDLED_CHAIN}</code>, the chain the site shows. The API
          pins its files&apos; SHA-256 values in a test and serves them only if the database is
          unreachable, and the orchestration repo rebuilds each chain from the sim and checks
          it against its own committed copy. The portal does not hold
          parquet: its <code className={code}>fixtures/api-snapshots/</code> are the API&apos;s{" "}
          <code className={code}>/summary/*</code> responses, written with a manifest of
          SHA-256s by the API&apos;s own export script, and they are all its pages read
          offline. Its other <code className={code}>fixtures/</code> are row responses captured
          for the <code className={code}>/api/*</code> proxy routes, except{" "}
          <code className={code}>health.json</code>, which is written by hand. Each repo carries its own copy so it can be cloned and run alone.
        </p>
      </section>

      <section className="space-y-4" id="repos">
        <h2 className="text-2xl font-semibold tracking-tight">Repositories</h2>
        <div className="space-y-6">
          <RepoBlock
            name="knot-shore-grocery-simulation-engine"
            tagline="Synthetic data generator"
            href="https://github.com/Caseykelly87/Knot-shore-grocery-simulation-engine"
            body={
              <>
                Python CLI that writes daily store summaries, department sales and an anomaly log
                for each store of a chain file, from its opening date, and 10 departments. Random
                streams are keyed on seed, date, stage and
                store, and every file is written with LF line endings, so output is
                byte-identical across runs and operating systems.
              </>
            }
          />
          <RepoBlock
            name="economic-data-etl"
            tagline="Validation, canonical files and detection"
            href="https://github.com/Caseykelly87/economic-data-etl"
            body={
              <>
                Validates the sim output, loads the grocery landing tables in Postgres with COPY,
                writes the canonical parquet files for the frozen window, runs nine detection
                rules whose thresholds are derived from the clean store-days, and scores the
                three department rules against the sim&apos;s injection log. A dbt project
                builds the marts the API serves, and a separate macro pipeline loads FRED, BLS
                and USDA ERS series into the same database.
              </>
            }
          />
          <RepoBlock
            name="economic-data-api"
            tagline="Service layer"
            href="https://github.com/Caseykelly87/economic-data-api"
            body={
              <>
                FastAPI service for the grocery data and the macro marts. Each summary is one
                statement against a dbt mart (or the landing tables while the mart is behind),
                and the bundled copies of the canonical files are served only when the database
                is unreachable. <code className={code}>/health</code> reports the source, each
                mart and the last seven runs. The macro database is optional.
              </>
            }
          />
          <RepoBlock
            name="knot-shore-portal"
            tagline="Stakeholder web application"
            href="https://github.com/Caseykelly87/knot-shore-portal"
            body={
              <>
                Next.js 16 App Router application: dashboard at <code className={code}>/</code>,
                store index and drilldown at <code className={code}>/stores</code> and{" "}
                <code className={code}>/stores/[id]</code>, department index and drilldown at{" "}
                <code className={code}>/departments</code> and{" "}
                <code className={code}>/departments/[id]</code>, exception triage at{" "}
                <code className={code}>/exceptions</code>, and these about pages. Server
                components fetch the API&apos;s figures and map them; client components draw the
                charts. It runs offline against captured API responses or online against the API.
              </>
            }
          />
          <RepoBlock
            name="knot-shore-platform"
            tagline="Orchestration and end-to-end stack"
            href="https://github.com/Caseykelly87/knot-shore-platform"
            body={
              <>
                Brings the four service repos together as Git submodules and runs the pipeline
                with <code className={code}>docker compose up</code>: the sim generates the
                window, the ETL writes the canonical files, the API serves them and the portal
                shows them, all on <code className={code}>localhost</code>. It also holds the
                daily job that loads the hosted database, and the cross-repo checks, including
                the one that rebuilds each chain&apos;s canonical files from the sim and compares
                them with the committed copy in the ETL or the API.
              </>
            }
          />
        </div>
        <p className="text-sm text-muted-foreground">
          The deployment at{" "}
          <a
            href="https://knotshore.caseykelly.dev"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            knotshore.caseykelly.dev
          </a>{" "}
          is the hosted version: the portal on Vercel in online mode, reading the API on Google
          Cloud Run, which reads the Postgres database the daily job loads. See{" "}
          <a href="#live-pipeline" className="underline hover:text-foreground">
            The live pipeline
          </a>
          .
        </p>
      </section>

      <section className="space-y-4" id="modes">
        <h2 className="text-2xl font-semibold tracking-tight">Operational modes</h2>
        <p>
          The portal switches on <code className={code}>API_MODE</code>: offline imports the
          API&apos;s captured summary responses, online reads the API&apos;s summary endpoints and
          caches the pages until they are revalidated. If the API cannot be reached, a page is
          built from the captured responses and says so on the page (see{" "}
          <Link
            href="/about/operations#fallback-visibility"
            className="underline hover:text-foreground"
          >
            Fallback visibility
          </Link>
          ). The API serves its database when one is configured and has data, and its bundled
          files otherwise, and every summary it returns names its source. In database mode a
          summary is one statement against a dbt mart, or the same figures from the landing
          tables while the mart is missing or behind; the answer&apos;s{" "}
          <code className={code}>served_from</code> says which, and the portal passes it on in a
          page attribute and in <code className={code}>/api/health</code> for the platform&apos;s
          checks. The two choices are
          independent: an online portal can talk to an API that is serving files, and its pages
          then say &quot;API fixtures&quot;.
        </p>
      </section>

      <section className="space-y-4" id="live-pipeline">
        <h2 className="text-2xl font-semibold tracking-tight">The live pipeline</h2>
        <p>
          The public site runs a daily, hosted version of the platform. Every service is on a
          free tier, so the first request after an idle spell can take several seconds while
          the API and the database wake up. It works like this:
        </p>
        <ul className="list-disc list-outside ml-5 space-y-2">
          <li>
            <strong>A daily job</strong>, a GitHub Actions workflow in the platform repo,
            loads every missing business date from the last loaded date through yesterday
            (America/Chicago): the sim generates each day with the fixed seed, and the ETL
            validates it, runs detection over a date range with its lookback and writes the
            rows to Postgres with COPY in one transaction per date. It then builds the dbt
            marts while holding a database lock, so two builds cannot overlap, and refreshes
            and warms the portal&apos;s cached pages. Google Cloud Scheduler dispatches the
            workflow at {DAILY_DISPATCH_UTC} and the run records that trigger; GitHub&apos;s own
            schedule at {BACKUP_SCHEDULE_UTC} is the backup. Both are best effort. A macro data refresh
            (FRED, BLS, USDA ERS) runs alongside and cannot stop the grocery load. A repository
            variable switches the workflow on, so a copy of the repo without it does nothing.
          </li>
          <li>
            <strong>Postgres</strong> (Neon, version 16) holds the landing tables, the run log
            and the dbt marts; the ETL owns the schema through {countWord(ETL_MIGRATIONS.length)} Alembic migrations. The
            marts have enforced contracts, and three of them (store-day, department-day and
            the exception list) are incremental.
          </li>
          <li>
            <strong>The API</strong> runs on Google Cloud Run with zero minimum instances and
            reads the database through a pooled, read-only connection. Its summary endpoints
            give each portal page its aggregates in one response, each read with one statement
            from a dbt mart, with a freshness block: the source, the data-through date, the
            last run and a stale flag. If a mart is missing or behind, the same figures come
            from the landing tables. Only when the database is unavailable does it serve its
            bundled files, and it says so.
          </li>
          <li>
            <strong>The portal</strong> runs on Vercel in online mode. Its pages are cached and
            rendered again only when the daily job, after its run is final, calls{" "}
            <code className={code}>POST /api/revalidate</code> with a shared secret. Each data
            page shows its source, data-through date and a stale badge, judged each time the page
            is rendered (at least hourly), when the data is more than two days behind. If the API
            cannot be reached, cached pages keep being served; a page that has to be rendered
            then uses the captured responses, says so, and is rendered from the API again on the
            first visit after 5 minutes.
          </li>
        </ul>
        <p>
          The two-year window from 2024-01-01 to 2025-12-31 stays frozen as the reference: the
          tests, the holdout evaluation, the bundled fixtures and offline mode all use it, and
          the live tables are designed to reproduce it exactly for those dates. See{" "}
          <Link
            href="/about/decisions#cached-pages-revalidated-by-the-pipeline"
            className="underline hover:text-foreground"
          >
            Cached pages revalidated by the pipeline
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="operational-responsibilities">
        <h2 className="text-2xl font-semibold tracking-tight">Operational responsibilities</h2>
        <ul className="list-disc list-outside ml-5 space-y-3">
          <li>
            <strong>A failed daily run opens an issue.</strong> The macro refresh and the
            grocery load run on the schedule above;{" "}
            <code className={code}>python -m src.main</code> in the ETL is incremental and safe
            to rerun. A failed run opens or updates a &ldquo;{FAILED_RUN_ISSUE_TITLE}&rdquo; issue
            in the platform repo, and a failed scheduler dispatch raises a Cloud Monitoring
            email alert. A run that loads late but succeeds alerts no one; it shows in{" "}
            <code className={code}>/health</code>.
          </li>
          <li>
            <strong>The frozen canonical is regenerated by hand.</strong> The daily job only
            appends later days. The sequence is: sim
            backfill, ETL build, copy the five files into the API and update its hash pins, then
            export the summary snapshots into the portal with the API&apos;s{" "}
            <code className={code}>scripts/export_summary_snapshots.py</code> and regenerate the
            row fixtures with{" "}
            <code className={code}>scripts/regenerate_offline_fixtures.py</code>. The API&apos;s hash
            test fails on a stale copy of the five files. The portal checks its snapshots against
            their manifest; whether the manifest matches the API is checked where both are
            present, by the export script&apos;s <code className={code}>--check</code>. The cautionary tale is{" "}
            <Link
              href="/about/lessons#the-off-by-one-in-the-canonical-backfill-default"
              className="underline hover:text-foreground"
            >
              The off-by-one in the canonical backfill default
            </Link>
            .
          </li>
          <li>
            <strong>The API reports its own state.</strong>{" "}
            <code className={code}>/health</code> says what the summaries are served from, whether
            each mart is current, how the last seven runs ended and what started them, and
            whether the data has reached the date it should have; an operator alerts when a
            production deployment is not on the database or not on target.
          </li>
        </ul>
      </section>

      <section className="space-y-4" id="testing">
        <h2 className="text-2xl font-semibold tracking-tight">Testing</h2>
        <p>
          Each repo runs its own suite in CI; the three Python repos also run mypy, and the ETL
          and API suites include integration tests against PostgreSQL 16. I aimed for tests first on new behaviour and on
          every bug fix, and I won&apos;t claim the test always came first. The tests that
          matter most are the cross-boundary ones: the ETL reads a real sim output contract,
          re-running detection must equal the committed flags, the API pins the canonical
          hashes and the constants it copies from the ETL and checks its marts, landing tables
          and files give the same answers, and the portal checks its captured responses against
          their manifest and its payload types against the API&apos;s OpenAPI document.
        </p>
        <p>
          Integrity canaries, values that only change when the data does: the API&apos;s{" "}
          <code className={code}>/dashboard-summary</code> for calendar 2025 reports{" "}
          <code className={code}>$698,278,530.44</code> in sales (the dashboard card covers both
          years, $1,317,246,242.16); store 1&apos;s drilldown shows{" "}
          <code className={code}>$37,275,001.50</code> for 2025, the same as in the reference
          chain, because adding stores leaves the others&apos; rows unchanged; and the live
          chain&apos;s frozen window holds 1,289 flags:{" "}
          <code className={code}>department_reconciliation</code> 426,{" "}
          <code className={code}>department_coverage</code> 325,{" "}
          <code className={code}>labor_pct_band</code> 166,{" "}
          <code className={code}>gross_margin_band</code> 163,{" "}
          <code className={code}>transactions_band</code> 52,{" "}
          <code className={code}>revenue_band</code> 46,{" "}
          <code className={code}>revenue_zscore_28d</code> 40,{" "}
          <code className={code}>yoy_comp</code> 40 and{" "}
          <code className={code}>avg_ticket_band</code> 31.
        </p>
      </section>

      <section className="space-y-4" id="observability">
        <h2 className="text-2xl font-semibold tracking-tight">Observability</h2>
        <p>
          The Python repos log structured JSON through structlog, with stdlib log records bridged
          in, and the portal logs through pino. The API accepts an incoming{" "}
          <code className={code}>X-Request-ID</code> only when it is a UUID, and the portal
          applies the same rule and forwards the id upstream, so one id follows a request
          through the portal&apos;s route handler into the API&apos;s logs. The portal&apos;s
          page fetchers do not log a request id.
        </p>
        <p>
          The API exposes Prometheus metrics at <code className={code}>/metrics</code>; the
          portal exposes its own at <code className={code}>/api/metrics</code> from a registry
          kept on <code className={code}>globalThis</code>, because Next.js bundles each route
          separately. The portal&apos;s route answers only a scraper that sends the bearer token
          in <code className={code}>METRICS_TOKEN</code>, and a 404 to anyone else. On a serverless host each instance keeps its own counters, so the
          portal&apos;s metrics are meaningful in the container deployment, not on Vercel.
        </p>
      </section>

      <section className="space-y-4" id="learn-more">
        <h2 className="text-2xl font-semibold tracking-tight">Learn more</h2>
        <ul className="list-disc list-inside text-muted-foreground space-y-1">
          <li>
            <Link href="/about/sim-engine" className="hover:text-foreground transition-colors underline">
              Simulation engine
            </Link>
            : seeding, the margin model, injected anomalies
          </li>
          <li>
            <Link href="/about/etl" className="hover:text-foreground transition-colors underline">
              ETL
            </Link>
            : data quality checks, detection rules and how their thresholds were set
          </li>
          <li>
            <Link href="/about/api" className="hover:text-foreground transition-colors underline">
              API
            </Link>
            : per-file sources, health, endpoints, status codes
          </li>
          <li>
            <Link href="/about/portal" className="hover:text-foreground transition-colors underline">
              Portal
            </Link>
            : server-component data flow, where the portal computes, charts
          </li>
          <li>
            <Link href="/about/detection-quality" className="hover:text-foreground transition-colors underline">
              Detection quality
            </Link>
            : what detection is and is not measured on
          </li>
        </ul>
        <p>
          The{" "}
          <Link href="/about/decisions" className="hover:text-foreground transition-colors underline">
            decisions
          </Link>{" "}
          index lists each non-obvious choice with its rationale and trade-offs.
        </p>
      </section>
    </article>
  );
}

interface RepoBlockProps {
  name: string;
  tagline: string;
  body: React.ReactNode;
  href?: string;
}

function RepoBlock({ name, tagline, body, href }: RepoBlockProps) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="space-y-1 mb-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="text-base font-semibold font-mono">{name}</h3>
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-muted-foreground underline hover:text-foreground transition-colors"
            >
              View on GitHub →
            </a>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">{tagline}</p>
      </div>
      <div className="text-sm leading-relaxed">{body}</div>
    </div>
  );
}

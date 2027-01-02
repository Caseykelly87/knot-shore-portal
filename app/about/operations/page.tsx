import Link from "next/link";
import { DETECTION, caughtText, falsePositiveText, scopeText } from "@/lib/about/detection-figures";
import { countWord, listOf } from "@/lib/formatters";
import {
  BACKUP_SCHEDULE_UTC,
  DAILY_DISPATCH_UTC,
  ETL_MIGRATIONS,
  FAILED_RUN_ISSUE_TITLE,
  PYTHON_SERVICE_REPOS,
} from "@/lib/about/platform-facts";

export const metadata = {
  title: "Operations: Knot Shore Portal",
  description:
    "What a production deployment of the Knot Shore platform would require beyond what is currently built.",
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface Consideration {
  heading: string;
  body: React.ReactNode;
}

interface OperationsSection {
  title: string;
  intro?: React.ReactNode;
  considerations: Consideration[];
}

const SECTIONS: OperationsSection[] = [
  {
    title: "Data storage",
    intro: (
      <p>
        The grocery data and the macro series both live in Postgres 16 on Neon&apos;s free
        tier. The ETL owns the schema through {countWord(ETL_MIGRATIONS.length)} Alembic
        migrations ({ETL_MIGRATIONS[0].id} to {ETL_MIGRATIONS[ETL_MIGRATIONS.length - 1].id}):{" "}
        {listOf(ETL_MIGRATIONS.map((m) => m.adds))}. dbt builds the marts the API
        serves from those tables. What a free tier does not give is what a production
        database would need.
      </p>
    ),
    considerations: [
      {
        heading: "A database beyond the free tier",
        body: (
          <p>
            Neon&apos;s free tier limits storage and compute, and it scales compute to zero
            when idle, so the first query after a quiet spell is slow. The migrations and the
            load run in CI against a real PostgreSQL 16 server, which covers the schema and the
            SQL but not the hosting. I have not tested restoring from a backup, and there is
            no separate staging database. The macro pipeline still defaults to SQLite when{" "}
            <code className="bg-muted px-1 rounded">DATABASE_URL</code> is not set, so a clone
            runs without a server; the hosted deployment sets it, and no grocery table exists
            in SQLite.
          </p>
        ),
      },
      {
        heading: "Growth of the grocery tables",
        body: (
          <p>
            The live grocery rows are in the landing tables, loaded with COPY one date at a
            time, and the large marts (store-day, department-day, exceptions) are incremental,
            so a daily build touches new dates. The parquet files that remain in git, the
            ETL&apos;s canonical and the API&apos;s bundled copy, are the frozen 2024 to 2025
            reference and the files the API serves only when the database is unreachable;
            they are about 2.9MB together, most of it the API&apos;s larger chain. The first limit I would meet is the free tier&apos;s
            storage, well before query speed. After that: partitioning the landing tables by
            date, a retention rule for old run-log rows, and a separate analytical store
            only if a mart build stops fitting in the job&apos;s time limit.
          </p>
        ),
      },
    ],
  },
  {
    title: "Scheduling and orchestration",
    intro: (
      <p>
        The daily job runs without anyone starting it. Google Cloud Scheduler dispatches the
        platform repo&apos;s GitHub Actions workflow at {DAILY_DISPATCH_UTC} and the run records its
        trigger as <code className="bg-muted px-1 rounded">cloud-scheduler</code>; GitHub&apos;s
        own schedule at {BACKUP_SCHEDULE_UTC} is the backup; when it finds nothing left to load
        and the data is already on target, it skips the dbt build and the page refresh. The job loads each missing date with COPY, runs detection, builds the dbt marts
        while holding a database lock so two builds cannot overlap, then revalidates and warms
        the portal&apos;s cached pages. The macro refresh runs alongside and cannot stop the
        grocery load. Both triggers are best effort, because GitHub may start a scheduled
        run late.
      </p>
    ),
    considerations: [
      {
        heading: "An orchestrator and an alert on failure",
        body: (
          <p>
            One workflow with ordered steps is enough for one daily load. An orchestrator
            (Airflow, Prefect, Dagster) would add per-task retries, backfill by task and a run
            history UI, at the cost of a service to host. A failed or cancelled run opens an
            issue titled &ldquo;{FAILED_RUN_ISSUE_TITLE}&rdquo; in the platform repo, or comments on
            the one already open, and GitHub emails the repo&apos;s watchers; the run also shows
            in the Actions tab and in the{" "}
            <code className="bg-muted px-1 rounded">recent_runs</code> list that{" "}
            <code className="bg-muted px-1 rounded">/health</code> returns. A dispatch that
            Cloud Scheduler fails to deliver raises a Cloud Monitoring alert by email, which
            the owner sets up with the platform&apos;s{" "}
            <code className="bg-muted px-1 rounded">scripts/setup_scheduler_alert.sh</code>.
            The same alert catches an expired dispatch token and a workflow GitHub has
            disabled after 60 days without a commit, because either makes the dispatch fail;
            the runbook keeps dated reminders for both so they can be handled before the
            alert fires.
          </p>
        ),
      },
      {
        heading: "A workflow for canonical regeneration",
        body: (
          <p>
            The frozen 2024 to 2025 reference files are regenerated by hand; the daily job
            only appends the days after them. In production, regeneration could stay manual
            (an operator triggers it deliberately, perhaps as part of a quarterly data refresh
            process) or be automated against a schedule. Either is defensible; the question
            is who owns the decision to regenerate.
          </p>
        ),
      },
    ],
  },
  {
    title: "Authentication and authorization",
    intro: (
      <p>
        The analytics have neither: every public page and endpoint is open. Signed-in exception
        triage is the exception, with a sign-in, per-workspace roles and row-level security in
        the database. A production deployment of the analytics would need both.
      </p>
    ),
    considerations: [
      {
        heading: "Authentication",
        body: (
          <p>
            Reverse-proxy auth (auth handled by the infrastructure layer, NGINX,
            Cloudflare Access, OAuth proxy) is the simplest path for an analytical demo
            platform. Application-layer auth (FastAPI&apos;s OAuth2 dependency, JWT) is the
            next step if per-user state becomes necessary.
          </p>
        ),
      },
      {
        heading: "Principal-header middleware wiring",
        body: (
          <p>
            The API already threads <code className="bg-muted px-1 rounded">X-Request-ID</code>{" "}
            through every layer via request-correlation middleware; the same middleware shape is
            the extension point that would capture the authenticated principal at the first
            proxied deployment. Reverse-proxy auth (the simpler option above) terminates the
            auth check at the proxy and forwards the result as a header like{" "}
            <code className="bg-muted px-1 rounded">X-Forwarded-User</code>; an API middleware
            reads that header into a request-scoped context object that downstream handlers and
            log lines can rely on. This pairs with the{" "}
            <Link
              href="/about/decisions#authentication-at-the-infrastructure-layer"
              className="underline hover:text-foreground"
            >
              Authentication at the infrastructure layer
            </Link>{" "}
            decision card; that card explains why nothing in the platform reads a principal
            today, and the middleware shape above is the specific surface that absorbs one when
            it&apos;s added.
          </p>
        ),
      },
      {
        heading: "Authorization",
        body: (
          <p>
            Currently every public endpoint serves the same data. In production, store managers
            might see only their store&apos;s data; regional managers see their region;
            corporate sees everything. RBAC via JWT claims is the standard pattern; the API
            would need to filter query results by the caller&apos;s authorization scope.
          </p>
        ),
      },
    ],
  },
  {
    title: "Caching and performance",
    intro: (
      <p>
        The API answers each summary request with one statement against a dbt mart when the
        mart is current, with the same figures computed from the landing tables when it is
        not, and from its bundled files only when the database is unreachable. Its row
        endpoints filter and page in SQL. It keeps summary results in process, keyed on the
        latest pipeline run, so each Cloud Run instance has its own copy. The portal&apos;s
        data pages and drilldowns are prerendered in both modes; in online
        mode they stay cached until the pipeline job revalidates them.
      </p>
    ),
    considerations: [
      {
        heading: "Caching beyond one copy per instance",
        body: (
          <p>
            A summary is one statement against a table the build has already
            aggregated, and its result is cached per pipeline run, so a repeated request
            costs one small query: the check of the newest run that tells the cache whether its
            copy is still current. The cache is per process, and Cloud Run runs at most one
            instance here, so nothing is shared. Past that, the next step is a shared cache
            such as Redis, or a CDN in front of the API for the summary paths; the data
            changes once a day, so a day-scale cache keyed on the data-through date would
            be correct.
          </p>
        ),
      },
      {
        heading: "CDN-level caching for the portal",
        body: (
          <p>
            The dashboard, the indexes, the detection-quality page and every store and
            department drilldown are static in both modes; the exceptions page renders on each
            request because its view is in the URL, and the API answer for each view is cached.
            In online mode the pages and those answers are revalidated on demand when the
            pipeline job calls{" "}
            <code className="bg-muted px-1 rounded">/api/revalidate</code>. After a 200 the job
            must request each of them (the five index pages, then a drilldown for every store
            and department the API lists at that moment, so a store that opened after the build
            is included) and check that the
            HTML carries <code className="bg-muted px-1 rounded">data-source=&quot;database&quot;</code>{" "}
            and the new data-through date, retrying briefly; otherwise the first visitor renders
            them, possibly after the API has scaled to zero, and gets the fixture fallback. The
            drilldowns (
            <code className="bg-muted px-1 rounded">/stores/[id]</code> and{" "}
            <code className="bg-muted px-1 rounded">/departments/[id]</code>) are built from{" "}
            <code className="bg-muted px-1 rounded">generateStaticParams</code> from the store
            and department ids in the captured API responses, and any other id is rendered on
            its first request and cached the same way, so a visitor clicking into a store after
            a quiet spell gets the cached page instead of waiting on an API cold start that runs
            past the page&apos;s time budget.
          </p>
        ),
      },
      {
        heading: "Database connection pooling",
        body: (
          <p>
            The API&apos;s pool is two connections with a 10 second wait for a free one,
            because Cloud Run runs a single small instance against a serverless Postgres. A
            request that cannot get a connection, or whose statement the server cancels,
            gets a 503 with a retry hint and the next request tries the database again.
            More than one instance would call for a pooler in front of Neon (PgBouncer, or
            Neon&apos;s pooled connection string) and pool sizes tuned per environment.
          </p>
        ),
      },
    ],
  },
  {
    title: "Monitoring and alerting",
    intro: (
      <p>
        The platform has structured logging and Prometheus metrics. Production needs
        somewhere for those metrics to live, alerts on top of them, and runbooks for when
        alerts fire.
      </p>
    ),
    considerations: [
      {
        heading: "A metrics destination",
        body: (
          <p>
            The Prometheus metrics need somewhere to be scraped to. Grafana Cloud, Datadog,
            a self-hosted Prometheus + Grafana stack; the choice depends on org tooling.
          </p>
        ),
      },
      {
        heading: "Fallback visibility",
        body: (
          <p>
            A data page built from the portal&apos;s fixtures because the API failed says so on
            the page, next to its data-through date: the line is rendered from the
            page&apos;s own data, so it is true for that page. The footer only shows the
            configured mode, because the root layout renders before the page has read
            anything. The server logs{" "}
            <code className="bg-muted px-1 rounded">page_upstream_fallback</code> with the page
            and the reason, and the <code className="bg-muted px-1 rounded">/api/*</code>{" "}
            routes mark a fallback body with{" "}
            <code className="bg-muted px-1 rounded">X-Data-Source: fallback</code>, answer 503
            for a range their fixture does not hold, and log{" "}
            <code className="bg-muted px-1 rounded">upstream_unreachable</code>. What is
            missing is an alert on those log lines.
          </p>
        ),
      },
      {
        heading: "Log aggregation",
        body: (
          <p>
            The {listOf([...PYTHON_SERVICE_REPOS])} repos and the portal already emit structured
            JSON logs; production
            needs somewhere for those lines to be queryable. Loki paired with the same Grafana
            that scrapes the metrics is the lowest-friction path; Datadog or an existing ELK
            stack are equally fine choices, and the structured shape of the log lines is the
            same either way. The runbook content that goes alongside is concrete: what to do
            when <code className="bg-muted px-1 rounded">upstream_unreachable</code> or{" "}
            <code className="bg-muted px-1 rounded">page_upstream_fallback</code> spikes,
            what to check when the canonical regeneration falls behind schedule, and how to
            confirm whether a portal route is silently degrading to its fallback fixture.
          </p>
        ),
      },
      {
        heading: "OpenTelemetry traces",
        body: (
          <p>
            Structured logs and Prometheus metrics cover two legs of the observability triad;
            traces would cover the third. The spans worth wiring first are the request path
            through the request-correlation middleware, the upstream fetch from each page
            loader and <code className="bg-muted px-1 rounded">/api/*</code> route handler when
            the portal runs in online mode, and the data-layer transformations on the API side. With those
            three in place, a slow page render can be attributed to a specific upstream hop
            rather than guessed at from log timestamps.
          </p>
        ),
      },
      {
        heading: "Alerting on operational signals",
        body: (
          <p>
            The <code className="bg-muted px-1 rounded">/health</code> endpoint exists for
            this. Alerts that fire on: API returning 500s above baseline; API reporting{" "}
            <code className="bg-muted px-1 rounded">fixture</code> mode unexpectedly, or{" "}
            <code className="bg-muted px-1 rounded">served_from</code> not{" "}
            <code className="bg-muted px-1 rounded">mart</code>, or{" "}
            <code className="bg-muted px-1 rounded">on_target</code> false (the
            silent-fallback risk called out in the{" "}
            <Link
              href="/about/decisions#two-mode-demo-as-first-class"
              className="underline hover:text-foreground"
            >
              Two-mode demo as first-class
            </Link>{" "}
            decision); macro pipeline failing to produce expected output; canonical
            regeneration falling behind schedule.
          </p>
        ),
      },
      {
        heading: "SLO definitions",
        body: (
          <p>
            Latency targets, availability targets, freshness targets. The platform
            doesn&apos;t have these because the demo doesn&apos;t need them; production
            would establish them as part of the deploy contract.
          </p>
        ),
      },
      {
        heading: "Runbooks",
        body: (
          <p>
            When alerts fire, someone has to know what to do. The platform repo&apos;s
            runbook (<code className="bg-muted px-1 rounded">docs/runbook.md</code>) covers the
            daily trigger, releases, switching and rolling back the live chain, re-running and
            backfilling days, what to check when a run fails or a page is built from the
            fixtures, and restoring the database, and an Alerts section that says what each
            alert means, what to do when it fires, and the dates of the token and schedule
            reminders. The signals listed above that do not alert yet have no entry.
          </p>
        ),
      },
    ],
  },
  {
    title: "CI/CD and deployment",
    intro: (
      <p>
        Every repo has a GitHub Actions workflow that runs its lint and test suite. The three
        Python repos also run mypy, the ETL and API tests run against a PostgreSQL 16 service,
        and the ETL has a second job that builds the dbt project. The portal has a second job
        that installs, lints, type-checks and runs its tests on Windows. The portal runs on Vercel in
        online mode and the API on Google Cloud Run; a scheduled workflow in the platform repo
        runs the sim and the ETL against a Neon Postgres database every day and then refreshes
        the portal&apos;s cached pages. The{" "}
        <Link href="/about/architecture#live-pipeline" className="underline hover:text-foreground">
          architecture page
        </Link>{" "}
        describes the setup. The orchestration repo&apos;s compose stack runs the same services
        on one machine.
      </p>
    ),
    considerations: [
      {
        heading: "A coverage gate in CI",
        body: (
          <p>
            The three Python repos fail CI below 90% line coverage. The portal&apos;s workflow
            runs <code className="bg-muted px-1 rounded">pnpm test:coverage</code>, which
            measures <code className="bg-muted px-1 rounded">lib/</code> and{" "}
            <code className="bg-muted px-1 rounded">app/api/</code> with the v8 provider and
            fails below 90% of lines, statements or functions or 89.6% of branches, at least half a point
            under what it measures. Pages and components are
            covered by render tests but not measured. A threshold catches drops, not gaps, so it
            complements tests written against business rules rather than replacing them.
          </p>
        ),
      },
      {
        heading: "Environment promotion",
        body: (
          <p>
            Currently main = production. A real deploy would promote from main to staging to
            production with explicit promotion gates. Staging would be the place to verify
            canonical regenerations before they hit production.
          </p>
        ),
      },
      {
        heading: "Blue-green or canary deploys",
        body: (
          <p>
            For the API, a deployment strategy that doesn&apos;t have a window of
            unavailability. For the portal, Vercel&apos;s atomic deploys already handle
            this; the API would need its own pattern.
          </p>
        ),
      },
      {
        heading: "Rollback strategy",
        body: (
          <p>
            Currently rollback is &quot;git revert and redeploy.&quot; Production needs a
            faster path, keeping the prior deploy warm for rapid traffic shift.
          </p>
        ),
      },
    ],
  },
  {
    title: "Data quality",
    intro: (
      <p>
        The detection rules are themselves a kind of data quality monitor, flagging when a
        store&apos;s metrics deviate from expected bands. But this is business-anomaly
        detection, not data integrity monitoring.
      </p>
    ),
    considerations: [
      {
        heading: "Schema validation at pipeline boundaries",
        body: (
          <p>
            The ETL already checks its input before writing anything: row counts against an
            independent file search, dates against their folders, one row per store-day, no
            date gaps for any store, department store-days matching store store-days, and
            non-negative sales and counts. A framework such as Pandera or Great Expectations
            would make those checks declarative and add the same checks on the API side, which
            currently trusts the files it is given.
          </p>
        ),
      },
      {
        heading: "Freshness monitoring",
        body: (
          <p>
            &quot;When did the data last load?&quot; is already queryable:{" "}
            <code className="bg-muted px-1 rounded">/health</code> reports{" "}
            <code className="bg-muted px-1 rounded">data_through</code>, whether it has reached
            the target date (<code className="bg-muted px-1 rounded">on_target</code>) and the
            last seven runs with their trigger. What is not a metric is the age of the frozen
            canonical files; that is a manifest field in the sim engine output. The cautionary note that frames why freshness matters here is{" "}
            <Link
              href="/about/lessons#the-off-by-one-in-the-canonical-backfill-default"
              className="underline hover:text-foreground"
            >
              The off-by-one in the canonical backfill default
            </Link>
            .
          </p>
        ),
      },
      {
        heading: "Lineage tracking",
        body: (
          <p>
            The ETL&apos;s <code className="bg-muted px-1 rounded">warehouse/</code> folder is
            a dbt project on Postgres over the grocery landing tables, with four staging views
            and ten marts. The serving marts have enforced contracts, and exposures name the
            six API summary resources that read them. Its models declare their dependencies,
            so dbt can draw the path from each landing table through the staging views to the
            marts, and its tests state business rules on them. That covers the path from the
            landing tables to each page&apos;s figures. It does not cover the macro pipeline,
            whose marts are built by{" "}
            <code className="bg-muted px-1 rounded">src/marts.py</code>. The flow across
            repos, from the sim engine through the ETL and the API to the portal, is documented but not machine-tracked. A
            lineage tool that spanned them (dbt docs over a warehouse the API reads, or
            OpenLineage) would surface &quot;if I change column X in the sim engine, what
            downstream artifacts need to update?&quot;
          </p>
        ),
      },
    ],
  },
  {
    title: "Detection calibration",
    intro: (
      <p>
        Detection is measured against the sim&apos;s injection log on every regeneration (see
        the{" "}
        <Link href="/about/detection-quality" className="underline hover:text-foreground">
          detection quality
        </Link>{" "}
        page). That measurement has two limits a production deployment would have to remove
        before it could say anything about accuracy.
      </p>
    ),
    considerations: [
      {
        heading: "Scoring the value rules",
        body: (
          <p>
            Only the three department rules have injected anomalies to be scored against; for{" "}
            {scopeText()} they catch {caughtText(DETECTION.training)} and flag{" "}
            {falsePositiveText(DETECTION.training)}. The six value rules
            (revenue, labor cost, average ticket, transactions, year-over-year and z-score)
            have nothing injected to find, so their flags are reported as unlabelled outliers.
            Scoring them needs injected store-day value anomalies in the sim (a sales drop, a
            labor spike) or labelled real incidents. For that reason the value rules&apos;
            floor in the{" "}
            <Link
              href="/about/decisions#detection-contract-thresholds"
              className="underline hover:text-foreground"
            >
              detection-contract-thresholds decision
            </Link>{" "}
            is a ceiling on the clean store-days they flag, not a recall.
          </p>
        ),
      },
      {
        heading: "Thresholds derived from the data they are scored on",
        body: (
          <p>
            Every band is set from the sim&apos;s clean store-days at 0.1% tails, using the
            injection log to know which days are clean. So the scored figures are a regression
            check on this sim, not an estimate for new data. A holdout seed (43) is scored on
            the bands fitted on the training seed (42)
            {DETECTION.holdout
              ? `: for ${scopeText()} the scored rules catch ${caughtText(DETECTION.holdout)} and flag ${falsePositiveText(DETECTION.holdout)}`
              : ""}
            . That tests
            against fitting to specific injected rows, and it does not test other anomaly
            types, rates or size ranges, because the sim draws those from the same
            configuration for every seed. The honest next step is an evaluation set whose
            configuration differs from the fit; for real retail data, per-store seasonal
            and day-of-week baselines would replace the single band per profile, and the
            derivation would run on a held-out period.
          </p>
        ),
      },
    ],
  },
];

export default function OperationsPage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / Operations
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Operations</h1>
        <p className="text-lg text-muted-foreground">
          The platform is a demo. It works end-to-end, it deploys, the data is realistic, but
          it&apos;s deliberately incomplete for production use. This page documents what would
          change in a real deployment, layer by layer. Some of these are infrastructure
          additions (a paid database tier, an orchestrator); some are operational practices (alerting,
          runbooks); some are software changes (auth, caching). All are intentional non-features
          in the current state, named so a reviewer knows the scope was bounded deliberately.
        </p>
        <p className="text-sm text-muted-foreground">
          The pairing of what the architecture optimizes for and what it deliberately does not
          lives on the{" "}
          <Link href="/about/architecture" className="underline hover:text-foreground">
            Architecture
          </Link>{" "}
          page; this page covers what would change to lift the non-features.
        </p>
      </header>

      <nav aria-label="Sections on this page" className="rounded-lg border border-border bg-card p-5">
        <p className="text-sm font-medium mb-3">Areas</p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6 text-sm">
          {SECTIONS.map((section) => (
            <li key={section.title}>
              <a
                href={`#${slugify(section.title)}`}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-12">
        {SECTIONS.map((section) => (
          <SectionBlock key={section.title} section={section} />
        ))}
      </div>

      <section className="space-y-4 border-t border-border pt-8" id="meta">
        <p>
          None of these are missing in a critical sense. The platform is a demo, and the demo
          works. Each gap is named because production scope is real work that the demo
          deliberately doesn&apos;t include; naming them up front prevents &quot;why
          doesn&apos;t this do X&quot; questions and signals that the scope was bounded
          deliberately. A reviewer who reads this page should come away with the same
          understanding I had when building: this is what the platform is, and this is what it
          would become with deployment-grade investment.
        </p>
      </section>
    </article>
  );
}

function SectionBlock({ section }: { section: OperationsSection }) {
  return (
    <section className="space-y-5" id={slugify(section.title)}>
      <div className="space-y-3">
        <h2 className="text-2xl font-semibold tracking-tight">{section.title}</h2>
        {section.intro}
      </div>
      <div className="space-y-5">
        {section.considerations.map((consideration) => (
          <div
            key={consideration.heading}
            className="rounded-lg border border-border bg-card p-5 space-y-2"
            id={slugify(consideration.heading)}
          >
            <h3 className="text-base font-semibold tracking-tight">{consideration.heading}</h3>
            <div className="text-sm leading-relaxed">{consideration.body}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

import Link from "next/link";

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
        The platform currently uses SQLite as the macro pipeline&apos;s default database and
        committed parquet files for the grocery data. Production would need durable storage
        on both sides.
      </p>
    ),
    considerations: [
      {
        heading: "Postgres for the macro pipeline",
        body: (
          <p>
            SQLAlchemy abstracts the dialect, so no code changes are needed, only{" "}
            <code className="bg-muted px-1 rounded">DATABASE_URL</code> configuration.
            Migrations would be managed via Alembic (already a SQLAlchemy convention). Most of
            the macro pipeline&apos;s tests run on in-memory SQLite, which keeps the SQL
            portable, and the ETL and API repos also run integration tests on a real
            PostgreSQL 16 server in CI: the load, the mart build and the API&apos;s queries.
            What that does not cover is a managed database, connection pooling or a
            migration history.
          </p>
        ),
      },
      {
        heading: "Real storage for grocery data",
        body: (
          <p>
            The current pattern (parquet committed to git, byte-identical between ETL and
            API repos) is fine for under 1MB of fixtures. At ~50MB+ the binary diffs become
            annoying; at ~500MB+ git itself becomes the wrong tool. Options at scale: object
            storage (S3) with a checksum manifest; a separate analytical database (DuckDB,
            ClickHouse) that the API queries.
          </p>
        ),
      },
    ],
  },
  {
    title: "Scheduling and orchestration",
    intro: (
      <p>
        The macro pipeline has an entry point and idempotent state tracking. It does not
        have a scheduler.
      </p>
    ),
    considerations: [
      {
        heading: "A scheduler for the macro pipeline",
        body: (
          <p>
            Airflow, Prefect, Dagster, or GitHub Actions cron; the choice depends on
            existing org tooling. The pipeline is &quot;DAG-ready&quot; in the sense that
            it has clear inputs, outputs, and state, but the actual DAG definition would
            live in the orchestrator&apos;s config.
          </p>
        ),
      },
      {
        heading: "A workflow for canonical regeneration",
        body: (
          <p>
            Currently manual. In production, this could either stay manual (an operator
            triggers regeneration deliberately, perhaps as part of a quarterly data refresh
            process) or be automated against a schedule. Either is defensible; the question
            is who owns the decision to regenerate.
          </p>
        ),
      },
    ],
  },
  {
    title: "Authentication and authorization",
    intro: <p>The platform has neither. Production would need both.</p>,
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
            Currently every endpoint serves the same data. In production, store managers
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
        The API keeps one in-memory copy of each grocery file, filters its row endpoints per
        request, and keeps its summary results in process, keyed on the latest pipeline run.
        The portal&apos;s data pages and drilldowns are prerendered in both modes; in online
        mode they stay cached until the pipeline job revalidates them.
      </p>
    ),
    considerations: [
      {
        heading: "Caching beyond one copy per file",
        body: (
          <p>
            The file reads are already cached, keyed on path, modification time and size, and
            the summary endpoints cache their results per pipeline run, so the remaining
            per-request cost is the row endpoints&apos; filtering. At higher load the next step
            is a columnar engine (DuckDB) that filters without materializing whole frames.
          </p>
        ),
      },
      {
        heading: "CDN-level caching for the portal",
        body: (
          <p>
            The dashboard, the indexes, the exceptions page, the detection-quality page and
            every store and department drilldown are static in both modes, and in online mode they
            are revalidated on demand when the pipeline job calls{" "}
            <code className="bg-muted px-1 rounded">/api/revalidate</code>. After a 200 the job
            must request each of them (the list is{" "}
            <code className="bg-muted px-1 rounded">PAGES_TO_WARM</code> in{" "}
            <code className="bg-muted px-1 rounded">lib/warm-pages.ts</code>) and check that the
            HTML carries <code className="bg-muted px-1 rounded">data-source=&quot;database&quot;</code>{" "}
            and the new data-through date, retrying briefly; otherwise the first visitor renders
            them, possibly after the API has scaled to zero, and gets the fixture fallback. The
            drilldowns (
            <code className="bg-muted px-1 rounded">/stores/[id]</code> and{" "}
            <code className="bg-muted px-1 rounded">/departments/[id]</code>) are built from{" "}
            <code className="bg-muted px-1 rounded">generateStaticParams</code> and listed in
            the same array, both from the store and department ids in the captured API
            responses, so a visitor clicking into a store after a quiet spell gets the
            cached page instead of waiting on an API cold start that runs past the page&apos;s
            time budget.
          </p>
        ),
      },
      {
        heading: "Database connection pooling",
        body: (
          <p>
            The current SQLite-by-default setup doesn&apos;t need this; Postgres at
            production scale absolutely does. SQLAlchemy&apos;s engine handles pooling with
            sensible defaults; production would tune pool sizes per environment.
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
            <code className="bg-muted px-1 rounded">X-Data-Source: fallback</code> and log{" "}
            <code className="bg-muted px-1 rounded">upstream_unreachable</code>. What is
            missing is an alert on those log lines.
          </p>
        ),
      },
      {
        heading: "Log aggregation",
        body: (
          <p>
            Both Python repos and the portal already emit structured JSON logs; production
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
            <code className="bg-muted px-1 rounded">fixture</code> mode unexpectedly (the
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
            When alerts fire, someone has to know what to do. The most valuable production
            artifact that doesn&apos;t exist in the repo right now is a runbook covering
            the top five alerts and their resolution paths.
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
            Currently main = production. A real deploy would have main → staging →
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
            &quot;When was the last successful canonical regeneration?&quot; should be a
            queryable metric. Currently it&apos;s a manifest field in the sim engine
            output. The cautionary note that frames why freshness matters here is{" "}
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
            and seven marts. Its models declare their dependencies, so dbt can draw the path
            from each landing table through the staging views to the marts, and its tests
            state business rules on them. The API reads one of those marts,{" "}
            <code className="bg-muted px-1 rounded">marts.department_summary</code>, when it is
            current, so dbt traces that part of what the portal shows and not the rest, and it
            does not cover the macro pipeline, whose marts are built by{" "}
            <code className="bg-muted px-1 rounded">src/marts.py</code>. The flow across
            repos, sim engine → ETL → API → portal, is documented but not machine-tracked. A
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
            Only the three department rules have injected anomalies to be scored against; they
            catch 295 of 297 injected store-days with no false positives. The six value rules
            (revenue, labor cost, average ticket, transactions, year-over-year and z-score)
            have nothing injected to find, so their flags are reported as unlabelled outliers.
            Scoring them needs injected store-day value anomalies in the sim (a sales drop, a
            labor spike) or labelled real incidents. The regression floor in the{" "}
            <Link
              href="/about/decisions#detection-contract-thresholds"
              className="underline hover:text-foreground"
            >
              detection-contract-thresholds decision
            </Link>{" "}
            covers the scored rules only for that reason.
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
            the bands fitted on the training seed (42): the scored rules catch 313 of 313
            injected store-days and flag none of its 5,535 clean store-days. That tests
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
          additions (a database, a scheduler); some are operational practices (alerting,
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

      <nav className="rounded-lg border border-border bg-card p-5">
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

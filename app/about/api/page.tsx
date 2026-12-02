import Link from "next/link";
import { MermaidDiagram } from "@/components/about/MermaidDiagram";

export const metadata = {
  title: "API: Knot Shore Portal",
  description:
    "How the API serves the canonical files and macro data: per-file sources, health, endpoints, status codes, schemas and observability.",
};

const REQUEST_LIFECYCLE_DIAGRAM = `
graph LR
  C[Client request] --> M1[RequestLoggingMiddleware<br/>accept a UUID X-Request-ID or mint one]
  M1 --> M2[Bind contextvars<br/>structlog]
  M2 --> R[FastAPI router]
  R --> SVC[Service layer<br/>app/services/grocery.py]
  SVC --> CFG{grocery_file<br/>per file}
  CFG -->|env var set + file exists| LIVE[Live parquet]
  CFG -->|otherwise| FX[Bundled fixture<br/>app/fixtures/]
  LIVE --> P[read, cached on<br/>path, mtime, size]
  FX --> P
  P --> F[filter + paginate]
  F --> SCHEMA[Pydantic v2 serialize]
  SCHEMA --> RESP[JSON response]
  RESP --> METRICS[Metrics counters incremented]
`;

export default function ApiPage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / API
        </p>
        <p className="text-sm text-muted-foreground">
          <a
            href="https://github.com/Caseykelly87/economic-data-api"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            View source on GitHub →
          </a>
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">API</h1>
        <p className="text-lg text-muted-foreground">
          The HTTP service layer: FastAPI endpoints for the canonical grocery data and the macro
          series, with each grocery file read live or from a bundled copy.
        </p>
        <p className="text-sm text-muted-foreground">
          For the reasoning behind the choices this layer relies on, see the{" "}
          <Link href="/about/decisions" className="underline hover:text-foreground">
            Decisions
          </Link>{" "}
          page; for the bugs and surprises that shaped it, see{" "}
          <Link href="/about/lessons" className="underline hover:text-foreground">
            Lessons
          </Link>
          .
        </p>
      </header>

      <section className="space-y-4" id="role">
        <h2 className="text-2xl font-semibold tracking-tight">Role in the platform</h2>
        <p>
          The API is the platform&apos;s data delivery layer. The portal is its primary client,
          but it&apos;s independently usable: Swagger UI lives at{" "}
          <code className="bg-muted px-1 rounded">/docs</code>, the OpenAPI spec at{" "}
          <code className="bg-muted px-1 rounded">/openapi.json</code>, and any HTTP client can
          hit the endpoints directly.
        </p>
        <p>
          The grocery side reads Postgres when{" "}
          <code className="bg-muted px-1 rounded">DATABASE_URL</code> is set and the landing
          tables have rows, and otherwise five files: four parquet files and the
          detection-quality JSON (which it always reads from the file). Each file is cached in
          memory under its path, modification time and size, so a file rewritten in place is
          read again on the next request. The macro side reads the
          ETL&apos;s Postgres marts through SQLAlchemy and is optional: without database
          settings the macro endpoints answer 503 and everything else works. Both sides share
          one FastAPI app for middleware, logging and metrics.
        </p>
      </section>

      <section className="space-y-4" id="dual-mode">
        <h2 className="text-2xl font-semibold tracking-tight">Dual-mode operation</h2>
        <p>
          The dual-mode design exists for an operational reason. A demo platform needs to work
          for any reviewer landing on the URL, with no infrastructure to set up and no config to fill
          in. A real production deployment needs to work against live data sources
          with mounted parquet volumes or pointed at a regenerated canonical. The same code
          serves both shapes. Configuration is the only thing that changes between them, and
          neither mode is a degraded fallback.
        </p>
        <p>
          Each of the five grocery files resolves on its own. If its{" "}
          <code className="bg-muted px-1 rounded">*_PATH</code> variable (
          <code className="bg-muted px-1 rounded">STORE_METRICS_PATH</code>,{" "}
          <code className="bg-muted px-1 rounded">DEPARTMENT_METRICS_PATH</code>,{" "}
          <code className="bg-muted px-1 rounded">ANOMALY_FLAGS_PATH</code>,{" "}
          <code className="bg-muted px-1 rounded">DIM_STORES_PATH</code>,{" "}
          <code className="bg-muted px-1 rounded">DETECTION_QUALITY_PATH</code>) points at an
          existing file, that file is read (source <code className="bg-muted px-1 rounded">live</code>);
          otherwise the bundled copy in{" "}
          <code className="bg-muted px-1 rounded">app/fixtures/</code> is read (source{" "}
          <code className="bg-muted px-1 rounded">fixture</code>). The overall mode is{" "}
          <code className="bg-muted px-1 rounded">live</code> when all five are live,{" "}
          <code className="bg-muted px-1 rounded">fixture</code> when none is, and{" "}
          <code className="bg-muted px-1 rounded">mixed</code> otherwise. The resolution lives in
          one method in <code className="bg-muted px-1 rounded">app/core/config.py</code>:
        </p>
        <pre className="bg-muted p-3 rounded text-sm overflow-x-auto">
          <code>{`def grocery_file(self, name: str) -> tuple[str, str]:
    spec = GROCERY_FILES[name]
    live = getattr(self, spec.setting)
    if live and Path(live).is_file():
        return live, "live"
    return f"{self.GROCERY_FIXTURES_DIR}/{spec.filename}", "fixture"`}</code>
        </pre>
        <p>
          A partial configuration therefore serves some files live and the rest from fixtures,
          and says so: the startup log line{" "}
          <code className="bg-muted px-1 rounded">grocery_data_source</code> is a warning
          whenever the mode is not <code className="bg-muted px-1 rounded">live</code>, and{" "}
          <code className="bg-muted px-1 rounded">/health</code> lists every file. An operator
          would{" "}
          <Link
            href="/about/operations#alerting-on-operational-signals"
            className="underline hover:text-foreground"
          >
            alert
          </Link>{" "}
          on a production deployment whose mode is anything but{" "}
          <code className="bg-muted px-1 rounded">live</code>.
        </p>
        <p>
          <code className="bg-muted px-1 rounded">/health</code> reports each pipeline
          separately. Top-level <code className="bg-muted px-1 rounded">status</code> is{" "}
          <code className="bg-muted px-1 rounded">unhealthy</code> (HTTP 503) when any grocery
          file is missing or cannot be parsed, <code className="bg-muted px-1 rounded">degraded</code>{" "}
          (HTTP 200) when a configured macro database does not answer, and{" "}
          <code className="bg-muted px-1 rounded">healthy</code> otherwise. A macro database
          that is not configured at all does not degrade the status. The payload never contains
          a filesystem path:
        </p>
        <pre className="bg-muted p-3 rounded text-sm overflow-x-auto">
          <code>{`{
  "status": "healthy" | "degraded" | "unhealthy",
  "version": "1.0.0",
  "grocery_pipeline": {
    "status": "healthy" | "unavailable",
    "mode": "database" | "live" | "fixture" | "mixed",
    "reason": null | "not_configured" | "unreachable" | "empty",
    "data_through": "2025-12-31",
    "last_run": null | { "run_id", "status", "started_at", "finished_at" },
    "stale": false,
    "datasets": {
      "store_daily_metrics": { "source": "database" | "live" | "fixture", "readable": true, "data_through": "2025-12-31" },
      "department_daily_metrics": { ... },
      "anomaly_flags": { ... },
      "dim_stores": { ... },
      "detection_quality": { ... }
    }
  },
  "macro_pipeline": {
    "status": "healthy" | "unavailable" | "not_configured",
    "reason": "present unless healthy"
  }
}`}</code>
        </pre>
        <p>
          &quot;Readable&quot; is a cheap probe: the parquet footer parses, or the JSON does.
          The portal&apos;s own <code className="bg-muted px-1 rounded">/api/health</code>{" "}
          relays this body in online mode. In offline mode, which is what the public deployment
          runs, it serves a hand-written body of the same shape: every data set from a fixture
          and readable, and the macro pipeline <code className="bg-muted px-1 rounded">not_configured</code>{" "}
          because the portal never reads macro data.
        </p>
        <p>
          For the live pipeline the API also has a database mode: when{" "}
          <code className="bg-muted px-1 rounded">DATABASE_URL</code> is set and the landing
          tables have rows, every grocery data set is read from Postgres, and otherwise the
          bundled files are served as before. Its{" "}
          <code className="bg-muted px-1 rounded">/summary/*</code> endpoints give each portal
          page its aggregates in one response (margins weighted by net sales, exact duplicate
          department rows dropped) with a freshness block, and{" "}
          <code className="bg-muted px-1 rounded">/freshness</code> returns that block alone. On
          the frozen 2024 to 2025 window both sources return the same payloads. The deployment
          to Cloud Run is designed but not done.
        </p>
        <p>
          The bundled files in <code className="bg-muted px-1 rounded">app/fixtures/</code> are
          copies of the ETL&apos;s committed canonical files. A test pins the SHA-256 of each
          (the JSON hashed with line endings normalized), and{" "}
          <code className="bg-muted px-1 rounded">scripts/check_etl_contract.py</code> checks the
          constants the API copies from the ETL, such as the rule ids and column lists, against
          an ETL checkout. See{" "}
          <Link
            href="/about/decisions#two-mode-demo-as-first-class"
            className="underline hover:text-foreground"
          >
            Two-mode demo as first-class
          </Link>{" "}
          and{" "}
          <Link
            href="/about/decisions#byte-identical-fixtures-across-repos"
            className="underline hover:text-foreground"
          >
            Byte-identical fixtures across repos
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="request-lifecycle">
        <h2 className="text-2xl font-semibold tracking-tight">Request lifecycle</h2>
        <MermaidDiagram source={REQUEST_LIFECYCLE_DIAGRAM} id="api-request-lifecycle" title="Lifecycle of one API request, from middleware to response" />
        <p>
          Every request passes through{" "}
          <code className="bg-muted px-1 rounded">RequestLoggingMiddleware</code> in{" "}
          <code className="bg-muted px-1 rounded">app/main.py</code>. It accepts an incoming{" "}
          <code className="bg-muted px-1 rounded">X-Request-ID</code> only when it is a
          canonical UUID and mints one otherwise, binds it to structlog&apos;s context so every
          log line carries it, and catches unhandled errors itself, so a 500 still gets the
          request id, the CORS headers and its log line. The route checks its query
          parameters, the service reads the file through the cache, pandas filters and pages,
          and Pydantic serializes. The cache holds one copy per file; the next step at larger
          scale is described in{" "}
          <Link
            href="/about/operations#caching-beyond-one-copy-per-file"
            className="underline hover:text-foreground"
          >
            caching and scale
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="endpoints">
        <h2 className="text-2xl font-semibold tracking-tight">Endpoints</h2>
        <p>
          Grocery endpoints read the canonical parquet files (or the bundled fixtures); macro
          endpoints read Postgres. All are GET.
        </p>
        <h3 className="text-lg font-semibold">Grocery</h3>
        <div className="space-y-3 text-sm">
          <EndpointRow
            method="GET"
            path="/store-metrics"
            body="Per-store-day metrics. Paginated. Filters: date range, store_id."
          />
          <EndpointRow
            method="GET"
            path="/department-metrics"
            body="Per-store-day-department metrics. Paginated. Filters: date range, store_id, department_id."
          />
          <EndpointRow
            method="GET"
            path="/dim-stores"
            body="Reference data for the 8 stores. Flat array, not paginated."
          />
          <EndpointRow
            method="GET"
            path="/anomalies"
            body="Anomaly flags from the canonical detection. Paginated. Filters: date range, store_id, severity_level, rule_id."
          />
          <EndpointRow
            method="GET"
            path="/dashboard-summary"
            body="Pre-aggregated daily dashboard payload. Required: start_date and end_date."
          />
          <EndpointRow
            method="GET"
            path="/insights/detection-quality"
            body="The ETL's detection report: scored rules with recall and false positives, unscored rules with flag counts, the scope and limits of the measurement, and a regression-floor verdict for the scored rules only. The portal's /about/detection-quality page renders it."
          />
        </div>
        <h3 className="text-lg font-semibold">Macro</h3>
        <div className="space-y-3 text-sm">
          <EndpointRow
            method="GET"
            path="/series"
            body="Macro-economic series catalog. Paginated. /series/{series_id} returns one series with its observations."
          />
          <EndpointRow
            method="GET"
            path="/metrics/inflation, /metrics/unemployment, /metrics/gdp"
            body="Inflation, unemployment and GDP series from their marts, each with its latest value and observations. Optional date range and series_id filters."
          />
          <EndpointRow
            method="GET"
            path="/insights/summary"
            body="Key indicators from the macro summary mart."
          />
        </div>
        <h3 className="text-lg font-semibold">Operational</h3>
        <div className="space-y-3 text-sm">
          <EndpointRow
            method="GET"
            path="/health"
            body="Pipeline-split health check: top-level status (healthy/degraded/unhealthy), grocery status, mode (live/fixture/mixed) and each file's source and readability, macro status with a reason. HTTP 200 for healthy or degraded, 503 for unhealthy. No filesystem paths."
          />
          <EndpointRow
            method="GET"
            path="/metrics"
            body="Prometheus text: HTTP request metrics from the instrumentator, plus counters for service calls and the grocery mode."
          />
        </div>
        <p>
          Every paginated endpoint enforces a 200-row maximum on the{" "}
          <code className="bg-muted px-1 rounded">limit</code> query parameter. Larger queries
          paginate; Pydantic validation rejects{" "}
          <code className="bg-muted px-1 rounded">limit &gt; 200</code> with a 422. The cap
          serves two purposes: keeping any single response payload under 100KB and forcing
          bulk readers to paginate explicitly. See{" "}
          <Link
            href="/about/decisions#200-row-api-limit"
            className="underline hover:text-foreground"
          >
            200-row API limit
          </Link>
          .
        </p>
        <p>
          Status codes beyond 200: <code className="bg-muted px-1 rounded">400</code> when{" "}
          <code className="bg-muted px-1 rounded">start_date</code> is after{" "}
          <code className="bg-muted px-1 rounded">end_date</code> on any ranged endpoint,{" "}
          <code className="bg-muted px-1 rounded">422</code> for a parameter that fails
          validation (an unknown <code className="bg-muted px-1 rounded">rule_id</code>, a limit
          above 200), and <code className="bg-muted px-1 rounded">503</code> when a dependency
          is missing: a macro endpoint with no database configured, or a grocery file that does
          not exist. The portal relays these as they are; it falls back to its own fixtures
          only when the upstream cannot be reached at all.
        </p>
      </section>

      <section className="space-y-4" id="schemas">
        <h2 className="text-2xl font-semibold tracking-tight">Schema discipline</h2>
        <p>
          Every endpoint declares its response shape via Pydantic v2 models in{" "}
          <code className="bg-muted px-1 rounded">app/schemas/</code>. The schemas are the
          response contract; FastAPI validates outputs against them and the OpenAPI spec is
          generated from them. Schema choices have operational consequences. A concrete
          example:
        </p>
        <p>
          Boston&apos;s Allston neighborhood has the ZIP code{" "}
          <code className="bg-muted px-1 rounded">02134</code>. If{" "}
          <code className="bg-muted px-1 rounded">zip_code</code> is declared as an integer
          field, pandas parses it as <code className="bg-muted px-1 rounded">2134</code> on the
          way in. <code className="bg-muted px-1 rounded">2134</code> is not a ZIP code, so every
          join against a ZIP reference table, geocoder or county crosswalk quietly misses that
          row and nothing raises an error. The data contract was &quot;ZIP is a number,&quot;
          the implication is &quot;leading zeros don&apos;t survive,&quot; and the cost is a
          store that drops out of every geographic lookup. Declaring ZIP as a five-character
          zero-padded string and coercing at the contract boundary costs a few lines of
          service-layer code and preserves the identifier.
        </p>
        <p>The two coercion patterns this repo uses:</p>
        <ul className="list-disc list-inside text-sm space-y-1">
          <li>
            ZIP and county_fips on <code className="bg-muted px-1 rounded">/dim-stores</code>{" "}
            are declared as <code className="bg-muted px-1 rounded">str</code> in the schema,
            even though the parquet stores them as int64. The service layer coerces via{" "}
            <code className="bg-muted px-1 rounded">f&quot;&#123;value:05d&#125;&quot;</code>{" "}
            at the contract boundary. They&apos;re identifiers, not numbers; arithmetic on a
            ZIP code is meaningless.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">open_date</code> on{" "}
            <code className="bg-muted px-1 rounded">/dim-stores</code> is declared as a typed{" "}
            <code className="bg-muted px-1 rounded">date</code> and serialized to ISO format by
            FastAPI&apos;s default JSON encoder. The parquet stores it as a string; the service
            coerces via <code className="bg-muted px-1 rounded">date.fromisoformat</code>.
          </li>
        </ul>
        <p>
          The pattern: where the storage type and the contract type differ, coerce at the
          contract boundary and declare the contract in Pydantic. Don&apos;t let storage
          decisions leak into the response shape. See{" "}
          <Link
            href="/about/decisions#zip-and-county-fips-as-zero-padded-strings"
            className="underline hover:text-foreground"
          >
            ZIP and county_fips as zero-padded strings
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="observability">
        <h2 className="text-2xl font-semibold tracking-tight">Observability</h2>
        <p>
          Structured JSON logs in production via structlog, with request correlation end-to-end
          on <code className="bg-muted px-1 rounded">X-Request-ID</code>. The configurator
          uses an <code className="bg-muted px-1 rounded">ExtraAdder</code> bridge to pick up
          stdlib <code className="bg-muted px-1 rounded">logging.info(...)</code> calls that
          carry <code className="bg-muted px-1 rounded">extra=&#123;...&#125;</code> dicts;
          without it, <code className="bg-muted px-1 rounded">extra</code> silently
          disappears from output. Story:{" "}
          <Link
            href="/about/lessons#the-structlog-stdlib-bridge-that-nearly-didn-t-work"
            className="underline hover:text-foreground"
          >
            The structlog/stdlib bridge that nearly didn&apos;t work
          </Link>
          .
        </p>
        <p>
          Prometheus metrics at <code className="bg-muted px-1 rounded">/metrics</code>. HTTP
          request counts, latencies and in-flight requests come from
          prometheus-fastapi-instrumentator. Two counters are the API&apos;s own:{" "}
          <code className="bg-muted px-1 rounded">service_call_total</code>, per grocery service
          function, and <code className="bg-muted px-1 rounded">grocery_data_source_total</code>,
          labelled with the overall grocery mode (<code className="bg-muted px-1 rounded">live</code>,{" "}
          <code className="bg-muted px-1 rounded">fixture</code> or{" "}
          <code className="bg-muted px-1 rounded">mixed</code>), so a deployment meant to be
          live that starts counting fixture requests is visible.
        </p>
      </section>

      <section className="space-y-4" id="code-organization">
        <h2 className="text-2xl font-semibold tracking-tight">Code organization</h2>
        <p>
          Source under <code className="bg-muted px-1 rounded">app/</code>. Tests under{" "}
          <code className="bg-muted px-1 rounded">tests/</code>:
        </p>
        <ul className="list-disc list-inside space-y-1 text-sm">
          <li>
            <code className="bg-muted px-1 rounded">app/main.py</code>: app construction,
            request middleware, CORS, routers, <code className="bg-muted px-1 rounded">/health</code>{" "}
            and the error handlers.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/api/routes/</code>: one router per
            endpoint family (anomalies, dashboard, department_metrics, dim_stores, insights,
            metrics, series, store_metrics); <code className="bg-muted px-1 rounded">app/api/dates.py</code>{" "}
            holds the shared date-range check.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/services/</code>:{" "}
            <code className="bg-muted px-1 rounded">grocery.py</code> (cached file reads,
            filtering, paging), <code className="bg-muted px-1 rounded">insights.py</code> (the
            detection report and its verdict), <code className="bg-muted px-1 rounded">economic.py</code>{" "}
            (macro queries).
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/schemas/</code>: Pydantic v2 response
            models.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/core/</code>:{" "}
            <code className="bg-muted px-1 rounded">config.py</code> (settings and per-file
            source resolution), <code className="bg-muted px-1 rounded">errors.py</code> (the 503
            error), <code className="bg-muted px-1 rounded">logging_config.py</code>,{" "}
            <code className="bg-muted px-1 rounded">metrics.py</code>.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/db/</code> and{" "}
            <code className="bg-muted px-1 rounded">app/models/</code>: the optional SQLAlchemy
            engine and the macro tables.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/fixtures/</code>: the five bundled
            canonical files.
          </li>
        </ul>
      </section>

      <section className="space-y-4" id="testing">
        <h2 className="text-2xl font-semibold tracking-tight">Testing</h2>
        <p>
          pytest on Python 3.12 with a 90% coverage floor in CI, plus ruff and mypy. Grocery
          tests run the real services against the bundled files, including a file rewritten in
          place between requests and a file that cannot be parsed. Macro queries are tested
          twice: on in-memory SQLite with the warehouse schemas attached, and in{" "}
          <code className="bg-muted px-1 rounded">tests/integration</code> against a real
          PostgreSQL 16 server that CI starts as a service (
          <code className="bg-muted px-1 rounded">TEST_DATABASE_URL</code>; skipped without it,
          and the database name must end in{" "}
          <code className="bg-muted px-1 rounded">_test</code> or start with{" "}
          <code className="bg-muted px-1 rounded">test_</code>). The Postgres tests cover the
          service queries (series order, stable pages, inclusive date bounds, NULL values,
          malformed dates), the macro routes including their 404, 400 and empty-database
          answers, and <code className="bg-muted px-1 rounded">/health</code> with a connected
          database. They create the tables from the API&apos;s own models, so they do not run
          the ETL&apos;s mart SQL. The grocery endpoints have their own database tests: every
          endpoint returns the same payload from the database as from the bundled files over
          the frozen window (<code className="bg-muted px-1 rounded">test_grocery_parity.py</code>,{" "}
          <code className="bg-muted px-1 rounded">test_summary_parity.py</code>), and the
          database states (empty, unreachable, busy) and their{" "}
          <code className="bg-muted px-1 rounded">/health</code> answers are tested too. Contract tests pin the bundled files&apos; hashes and the constants
          copied from the ETL. The 400 on inverted ranges is tested, and{" "}
          <code className="bg-muted px-1 rounded">/health</code> for combinations of file
          sources and database state.
        </p>
      </section>
    </article>
  );
}

interface EndpointRowProps {
  method: string;
  path: string;
  body: string;
}

function EndpointRow({ method, path, body }: EndpointRowProps) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-border bg-card p-3">
      <code className="text-xs font-mono font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded shrink-0">
        {method}
      </code>
      <div className="space-y-1 min-w-0">
        <code className="text-sm font-mono">{path}</code>
        <p className="text-xs text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

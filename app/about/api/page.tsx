import Link from "next/link";
import { API_BUNDLED_CHAIN, ETL_CANONICAL_CHAIN } from "@/lib/about/platform-facts";
import { MermaidDiagram } from "@/components/about/MermaidDiagram";

export const metadata = {
  title: "API: Knot Shore Portal",
  description:
    "How the API serves grocery data from Postgres marts, with bundled files as the fallback, and macro data: sources, health, endpoints, status codes, schemas and observability.",
};

const REQUEST_LIFECYCLE_DIAGRAM = `
graph LR
  C[Client request] --> M1[RequestLoggingMiddleware<br/>accept a UUID X-Request-ID or mint one]
  M1 --> M2[Bind contextvars<br/>structlog]
  M2 --> R[FastAPI router]
  R --> SVC[Service layer<br/>app/services/grocery.py]
  SVC --> SRC{DATABASE_URL<br/>set?}
  SRC -->|no| FX[Bundled files<br/>app/fixtures/]
  SRC -->|yes| SERVING{database serving<br/>with landing rows?}
  SERVING -->|yes| DB[Postgres]
  SERVING -->|no| RANGE{range ends inside<br/>the files?}
  RANGE -->|yes| FX
  RANGE -->|no| UNAV[503 with the last file date<br/>and Retry-After]
  DB --> MART{summary: mart<br/>current?}
  MART -->|yes| M[one statement<br/>on the mart]
  MART -->|no| L[same figures from<br/>the landing tables]
  DB --> ROWS[row endpoints:<br/>filter and page in SQL]
  FX --> FF[filter + paginate<br/>in memory]
  M --> CACHE[summary result cached<br/>per pipeline run]
  L --> CACHE
  CACHE --> SCHEMA[Pydantic v2 serialize]
  ROWS --> SCHEMA
  FF --> SCHEMA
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
          The HTTP service layer: FastAPI endpoints for the grocery data and the macro series.
          Grocery figures come from Postgres, summaries from dbt marts, and from bundled files
          when no database is configured or, for dates inside those files, when the database is
          not serving.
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
          tables have rows. Each <code className="bg-muted px-1 rounded">/summary/*</code>{" "}
          request is answered with one statement against the matching dbt mart; if that mart
          is missing or behind the latest load, the same figures are computed from the landing
          tables. Row endpoints filter and page in SQL. With no database configured the API
          serves five bundled files: four parquet files and the detection-quality JSON (which
          it always reads from the file). When a configured database is unreachable, empty or
          in error, it serves those files only for a request whose date range ends inside them,
          and answers any other grocery request 503 with the files&apos; last date and a
          Retry-After, so an outage never reads as zero sales. The
          macro side reads the ETL&apos;s Postgres marts through SQLAlchemy and is optional:
          without database settings the macro endpoints answer 503 and everything else works.
          Both sides share one FastAPI app for middleware, logging and metrics. The public
          deployment runs on Cloud Run with at most one instance and a pool of two
          connections, against a Neon free tier, so the first request after an idle spell can
          take several seconds.
        </p>
      </section>

      <section className="space-y-4" id="dual-mode">
        <h2 className="text-2xl font-semibold tracking-tight">Dual-mode operation</h2>
        <p>
          The dual-mode design exists for an operational reason. A demo platform needs to work
          for anyone who clones it, with no infrastructure to set up and no config to fill
          in. A deployment needs to work against a database the ETL loads. The same code
          serves both shapes, and configuration is the only thing that changes between them.
          The database is the primary source: every grocery data set switches together, so
          one request never mixes sources, and a database that fails is retried after a
          short wait while the files answer in the meantime. A database that is reachable but
          busy is not a reason to switch; the request gets a 503 with a retry hint.
        </p>
        <p>
          In files mode each of the five grocery files resolves on its own. If its{" "}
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
          <code className="bg-muted px-1 rounded">/health</code> lists every data set. An operator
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
          separately, and for the grocery side it says what the summaries are served from,
          whether each mart is readable and current, the last seven pipeline runs and whether
          the data has reached the date it should have. Top-level <code className="bg-muted px-1 rounded">status</code> is{" "}
          <code className="bg-muted px-1 rounded">unhealthy</code> (HTTP 503) when any grocery
          file is missing or cannot be parsed, <code className="bg-muted px-1 rounded">degraded</code>{" "}
          (HTTP 200) when a configured macro database does not answer, and{" "}
          <code className="bg-muted px-1 rounded">healthy</code> otherwise. A macro database
          that is not configured at all does not degrade the status. The payload never contains
          a filesystem path:
        </p>
        <pre className="bg-muted p-3 rounded text-sm overflow-x-auto">
          <code>{`{
  "status": "healthy",
  "version": "1.0.0",
  "grocery_pipeline": {
    "status": "healthy",
    "mode": "database",
    "reason": null,
    "data_through": "2025-12-31",
    "last_run": {
      "run_id": 7,
      "status": "succeeded",
      "started_at": "2026-12-03T10:07:04Z",
      "finished_at": "2026-12-03T10:08:39.500000Z"
    },
    "stale": false,
    "served_from": "mart",
    "marts": {
      "dashboard_summary": { "readable": true, "current": true, "data_through": "2025-12-31" },
      "store_summary": { "readable": true, "current": true, "data_through": "2025-12-31" },
      "department_summary": { "readable": true, "current": true, "data_through": "2025-12-31" },
      "exception_list": { "readable": true, "current": true, "data_through": "2025-12-31" },
      "dim_store": { "readable": true, "current": true, "data_through": null }
    },
    "recent_runs": [
      {
        "run_id": 7,
        "status": "succeeded",
        "macro_status": "succeeded",
        "trigger": "cloud-scheduler",
        "started_at": "2026-12-03T10:07:04Z",
        "finished_at": "2026-12-03T10:08:39.500000Z",
        "duration_seconds": 95.5,
        "rows_store": 10,
        "rows_department": 20,
        "rows_flags": 3
      }
    ],
    "on_target": true,
    "target_data_through": "2025-12-31",
    "datasets": {
      "store_daily_metrics": { "source": "database", "readable": true, "data_through": "2025-12-31" },
      "department_daily_metrics": { "source": "database", "readable": true, "data_through": "2025-12-31" },
      "anomaly_flags": { "source": "database", "readable": true, "data_through": "2025-12-31" },
      "dim_stores": { "source": "database", "readable": true, "data_through": null },
      "detection_quality": { "source": "live", "readable": true, "data_through": null }
    }
  },
  "macro_pipeline": {
    "status": "healthy",
    "last_refresh": {
      "status": "succeeded",
      "run_id": 7,
      "finished_at": "2026-12-03T10:08:30Z"
    }
  }
}`}</code>
        </pre>
        <p>
          The values above are an example of the shape; the real answer carries the current
          dates and run history, and{" "}
          <code className="bg-muted px-1 rounded">recent_runs</code> holds up to seven runs,
          newest first. The fields that change with the source:{" "}
          <code className="bg-muted px-1 rounded">mode</code> is{" "}
          <code className="bg-muted px-1 rounded">database</code>,{" "}
          <code className="bg-muted px-1 rounded">live</code>,{" "}
          <code className="bg-muted px-1 rounded">fixture</code> or{" "}
          <code className="bg-muted px-1 rounded">mixed</code>;{" "}
          <code className="bg-muted px-1 rounded">served_from</code> is{" "}
          <code className="bg-muted px-1 rounded">mart</code> when every mart is readable and
          current, <code className="bg-muted px-1 rounded">landing</code> when at least one
          summary falls back to the landing tables, and{" "}
          <code className="bg-muted px-1 rounded">fixture</code> when the files are served;{" "}
          <code className="bg-muted px-1 rounded">reason</code> is{" "}
          <code className="bg-muted px-1 rounded">not_configured</code>,{" "}
          <code className="bg-muted px-1 rounded">unreachable</code>,{" "}
          <code className="bg-muted px-1 rounded">error</code> or{" "}
          <code className="bg-muted px-1 rounded">empty</code> when the files are served, and
          null otherwise. In files mode{" "}
          <code className="bg-muted px-1 rounded">marts</code> and{" "}
          <code className="bg-muted px-1 rounded">on_target</code> are null and{" "}
          <code className="bg-muted px-1 rounded">recent_runs</code> is empty.{" "}
          <code className="bg-muted px-1 rounded">target_data_through</code> is yesterday in
          America/Chicago once 09:00 there has passed, and the day before until then;{" "}
          <code className="bg-muted px-1 rounded">on_target</code> says whether the data has
          reached it. <code className="bg-muted px-1 rounded">trigger</code> is the ETL&apos;s
          record of what started the run (
          <code className="bg-muted px-1 rounded">cloud-scheduler</code>,{" "}
          <code className="bg-muted px-1 rounded">github-schedule</code> or{" "}
          <code className="bg-muted px-1 rounded">manual</code>). The macro pipeline&apos;s{" "}
          <code className="bg-muted px-1 rounded">status</code> is{" "}
          <code className="bg-muted px-1 rounded">healthy</code>,{" "}
          <code className="bg-muted px-1 rounded">unavailable</code> or{" "}
          <code className="bg-muted px-1 rounded">not_configured</code>, with a{" "}
          <code className="bg-muted px-1 rounded">reason</code> unless healthy, and{" "}
          <code className="bg-muted px-1 rounded">last_refresh</code> is the latest run that
          tried the macro step, or null. A failed macro refresh changes no status.
        </p>
        <p>
          &quot;Readable&quot; is a cheap probe: in database mode the table or mart answers a
          query, and in files mode the parquet footer parses, or the JSON does.
          The portal&apos;s own <code className="bg-muted px-1 rounded">/api/health</code>{" "}
          relays this body in online mode. In offline mode it serves a hand-written body of the
          same shape: every data set from a fixture
          and readable, and the macro pipeline <code className="bg-muted px-1 rounded">not_configured</code>{" "}
          because the portal never reads macro data.
        </p>
        <p>
          The <code className="bg-muted px-1 rounded">/summary/*</code> endpoints give each
          portal page its aggregates in one response (margins weighted by net sales, exact
          duplicate department rows dropped) with a freshness block, and each response says
          what produced it: <code className="bg-muted px-1 rounded">served_from</code> is{" "}
          <code className="bg-muted px-1 rounded">mart</code>,{" "}
          <code className="bg-muted px-1 rounded">landing</code> or{" "}
          <code className="bg-muted px-1 rounded">fixture</code>.{" "}
          <code className="bg-muted px-1 rounded">/freshness</code> returns the freshness block
          alone. On the frozen 2024 to 2025 window the mart, the landing tables and the files
          return the same payloads, and tests check that. The public API runs in database mode
          on Google Cloud Run, reading a Neon Postgres database.
        </p>
        <p>
          The bundled files in <code className="bg-muted px-1 rounded">app/fixtures/</code> are
          the canonical files of the {API_BUNDLED_CHAIN} chain, built by the ETL&apos;s code; the
          ETL&apos;s own committed files hold the {ETL_CANONICAL_CHAIN} chain, so the two
          folders hold different data. A test pins the SHA-256 of each bundled file (the JSON
          hashed with line endings normalized), the platform rebuilds both chains&apos; files
          from the sim and compares each with its own committed copy, and{" "}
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
            href="/about/decisions#a-copy-of-the-canonical-files-in-each-repo"
            className="underline hover:text-foreground"
          >
            A copy of the canonical files in each repo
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
          parameters and the service resolves the source: Postgres when it has data, the
          bundled files otherwise. A summary is one statement against its mart, or the same
          figures from the landing tables, and its result is cached in process under the
          latest pipeline run; a row endpoint filters and pages in SQL (in memory over the
          files in files mode), and Pydantic serializes. The cache is one per instance; the
          next step at larger scale is described in{" "}
          <Link
            href="/about/operations#caching-beyond-one-copy-per-instance"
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
          Grocery endpoints read Postgres (summaries from the dbt marts) and fall back to the
          bundled files for dates inside them when the database is not serving; macro endpoints
          read Postgres. All
          are GET.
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
            body="Reference data for the stores open by the last date of the data. Flat array, not paginated."
          />
          <EndpointRow
            method="GET"
            path="/anomalies"
            body="Anomaly flags from the canonical detection. Paginated. Filters: date range, store_id, severity_level, rule_id."
          />
          <EndpointRow
            method="GET"
            path="/summary/dashboard, /summary/stores, /summary/stores/{store_id}, /summary/departments, /summary/departments/{department_id}, /summary/exceptions"
            body="The aggregates for one portal page each, with a freshness block and served_from (mart, landing or fixture). Each is one statement against its dbt mart when the mart is current."
          />
          <EndpointRow
            method="GET"
            path="/freshness"
            body="The freshness block alone: source, data_through, last run and the stale flag."
          />
          <EndpointRow
            method="GET"
            path="/dashboard-summary"
            body="Pre-aggregated daily dashboard payload. Required: start_date and end_date."
          />
          <EndpointRow
            method="GET"
            path="/insights/detection-quality"
            body="The ETL's detection report: scored rules with recall and false positives, unscored rules with flag counts, the scope and limits of the measurement, each rule's floor with its checks on two seeds and on the year after the last fit, and the verdict read from those checks. The portal's /about/detection-quality page renders it."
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
            body="Pipeline-split health check: top-level status (healthy/degraded/unhealthy), grocery status, mode, served_from, each mart's readability and currency, the last seven runs with their trigger, on_target against target_data_through, each data set's source and readability, and macro status with its last refresh. HTTP 200 for healthy or degraded, 503 for unhealthy. No filesystem paths, hosts or credentials."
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
          is missing: a macro endpoint with no database configured, a grocery file that does
          not exist, or a grocery request whose range runs past the bundled files while a
          configured database is not serving (body{" "}
          <code className="bg-muted px-1 rounded">detail</code>,{" "}
          <code className="bg-muted px-1 rounded">reason</code>,{" "}
          <code className="bg-muted px-1 rounded">data_through</code>). The portal relays these
          as they are; it falls back to its own fixtures only when the upstream cannot be
          reached at all, and only for a range its copy holds.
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
            even though the bundled parquet stores them as int64 (the database columns are text). The
            service layer coerces via{" "}
            <code className="bg-muted px-1 rounded">f&quot;&#123;value:05d&#125;&quot;</code>{" "}
            at the contract boundary. They&apos;re identifiers, not numbers; arithmetic on a
            ZIP code is meaningless.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">open_date</code> on{" "}
            <code className="bg-muted px-1 rounded">/dim-stores</code> is declared as a typed{" "}
            <code className="bg-muted px-1 rounded">date</code> and serialized to ISO format by
            FastAPI&apos;s default JSON encoder. The bundled parquet stores it as a string; the service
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
          labelled with the source that answered (for example{" "}
          <code className="bg-muted px-1 rounded">database</code> or{" "}
          <code className="bg-muted px-1 rounded">fixture</code>), so a deployment meant to be
          on the database that starts counting fixture requests is visible.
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
            metrics, series, store_metrics, summaries); <code className="bg-muted px-1 rounded">app/api/dates.py</code>{" "}
            holds the shared date-range check.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/services/</code>:{" "}
            <code className="bg-muted px-1 rounded">grocery.py</code> (the row endpoints),{" "}
            <code className="bg-muted px-1 rounded">grocery_repository.py</code> (the database
            and file readers behind one interface),{" "}
            <code className="bg-muted px-1 rounded">mart_summaries.py</code> and{" "}
            <code className="bg-muted px-1 rounded">summaries.py</code> (the page summaries from
            the marts and from the landing tables),{" "}
            <code className="bg-muted px-1 rounded">response_cache.py</code>,{" "}
            <code className="bg-muted px-1 rounded">health.py</code>,{" "}
            <code className="bg-muted px-1 rounded">insights.py</code> (the detection report and
            its verdict), <code className="bg-muted px-1 rounded">economic.py</code> (macro
            queries).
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
            <code className="bg-muted px-1 rounded">app/models/</code>: the SQLAlchemy engine
            and the table definitions for the macro data and the grocery landing tables.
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
          database. They create the tables from the API&apos;s own models, so by themselves they do
          not run the ETL&apos;s mart SQL; a separate check, run when{" "}
          <code className="bg-muted px-1 rounded">ETL_MARTS_DATABASE_URL</code> points at a
          database the ETL built, compares the marts with the landing-table answers. The grocery endpoints have their own database tests: every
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

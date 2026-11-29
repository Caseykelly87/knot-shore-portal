import Link from "next/link";
import { MermaidDiagram } from "@/components/about/MermaidDiagram";

export const metadata = {
  title: "API — Knot Shore Portal",
  description:
    "Architecture overview of the API: dual-mode operation, endpoint contracts, schema discipline, observability.",
};

const REQUEST_LIFECYCLE_DIAGRAM = `
graph LR
  C[Client request] --> M1[RequestLoggingMiddleware<br/>generate or accept X-Request-ID]
  M1 --> M2[Bind contextvars<br/>structlog]
  M2 --> R[FastAPI router]
  R --> SVC[Service layer<br/>app/services/grocery.py]
  SVC --> CFG{resolved_*_path<br/>config property}
  CFG -->|env var set + file exists| LIVE[Live parquet]
  CFG -->|otherwise| FX[Bundled fixture<br/>app/fixtures/]
  LIVE --> P[pandas read]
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
          The HTTP service layer. Exposes canonical grocery data and macro-economic data through
          a small set of FastAPI endpoints. Operates in either fixture or live mode per data
          source.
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
          The grocery side reads from parquet files (memory-mapped, fast). The macro side reads
          from Postgres via SQLAlchemy with connection pooling. The two sides are independent
          but live in the same FastAPI app for shared middleware, observability, and deployment
          surface.
        </p>
      </section>

      <section className="space-y-4" id="dual-mode">
        <h2 className="text-2xl font-semibold tracking-tight">Dual-mode operation</h2>
        <p>
          The dual-mode design exists for an operational reason. A demo platform needs to work
          for any reviewer landing on the URL — no infrastructure to set up, no config to fill
          in, just data. A real production deployment needs to work against live data sources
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
    "mode": "live" | "fixture" | "mixed",
    "files": {
      "store_daily_metrics": { "source": "live" | "fixture", "readable": true },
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
          runs, it serves a hand-written body of the same shape: every file from a fixture and
          readable, and the macro pipeline <code className="bg-muted px-1 rounded">not_configured</code>{" "}
          because the portal never reads macro data.
        </p>
        <p>
          The bundled fixtures themselves are byte-identical to the ETL repo&apos;s canonical
          parquets — same file size, same SHA-256, same row count. The integrity is verifiable
          by <code className="bg-muted px-1 rounded">cmp</code> at the repo boundary. See{" "}
          <Link
            href="/about/decisions#two-mode-demo-as-first-class"
            className="underline hover:text-foreground"
          >
            Two-mode demo as first-class
          </Link>{" "}
          for the full decision, including the honest note that &quot;fail loudly&quot; would
          be the correct production default; and{" "}
          <Link
            href="/about/decisions#byte-identical-fixtures-across-repos"
            className="underline hover:text-foreground"
          >
            Byte-identical fixtures across repos
          </Link>{" "}
          for the canonical-fixture flow.
        </p>
      </section>

      <section className="space-y-4" id="request-lifecycle">
        <h2 className="text-2xl font-semibold tracking-tight">Request lifecycle</h2>
        <MermaidDiagram source={REQUEST_LIFECYCLE_DIAGRAM} id="api-request-lifecycle" title="Lifecycle of one API request, from middleware to response" />
        <p>
          Every request passes through{" "}
          <code className="bg-muted px-1 rounded">RequestLoggingMiddleware</code> (a Starlette{" "}
          <code className="bg-muted px-1 rounded">BaseHTTPMiddleware</code> defined in{" "}
          <code className="bg-muted px-1 rounded">app/main.py</code>) that establishes an{" "}
          <code className="bg-muted px-1 rounded">X-Request-ID</code> (generated if absent,
          preserved if provided), binds it to structlog&apos;s contextvars, and ensures every
          subsequent log line carries the correlation ID. The route handler dispatches to a
          service-layer function; the service reads via the{" "}
          <code className="bg-muted px-1 rounded">resolved_*_path</code> property; pandas
          filters and paginates; Pydantic serializes; the response includes the request ID in
          its headers. The parquet read happens on every request — fine at fixture scale; the
          production-scale answer is{" "}
          <Link
            href="/about/operations#an-lru-cache-on-parquet-reads"
            className="underline hover:text-foreground"
          >
            an LRU cache on parquet reads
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
            body="Reference data for the 8 stores. Flat array (no pagination — small payload)."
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
            body="Detection-quality measurement: global and per-anomaly-type recall, false-positive rate, flag rate, and the pass/fail verdict against the detection contract. The portal's /about/detection-quality page renders it."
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
            body="Prometheus text format. Custom registry; counters for service calls and grocery_data_source mode."
          />
        </div>
        <p>
          Every paginated endpoint enforces a 200-row maximum on the{" "}
          <code className="bg-muted px-1 rounded">limit</code> query parameter. Larger queries
          paginate; Pydantic validation rejects{" "}
          <code className="bg-muted px-1 rounded">limit &gt; 200</code> with a 422. The cap
          serves two purposes — keeping any single response payload under 100KB and forcing
          bulk readers to paginate explicitly. See{" "}
          <Link
            href="/about/decisions#200-row-api-limit"
            className="underline hover:text-foreground"
          >
            200-row API limit
          </Link>
          .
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
            at the contract boundary. They&apos;re identifiers, not numbers — arithmetic on a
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
          carry <code className="bg-muted px-1 rounded">extra=&#123;...&#125;</code> dicts —
          without that, <code className="bg-muted px-1 rounded">extra</code> silently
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
          Prometheus metrics exposed at <code className="bg-muted px-1 rounded">/metrics</code>{" "}
          on a custom registry (not the global default). Three custom counters and a
          histogram: <code className="bg-muted px-1 rounded">service_call_total</code>{" "}
          (per service function),{" "}
          <code className="bg-muted px-1 rounded">grocery_data_source_total</code> (per
          service function, labeled <code className="bg-muted px-1 rounded">live</code> or{" "}
          <code className="bg-muted px-1 rounded">fixtures</code> so an operator can see mode
          changes over time), and a service-call latency histogram. The custom registry
          isolates the platform&apos;s metrics from any third-party library that might write
          to the global default registry at import time.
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
            <code className="bg-muted px-1 rounded">app/main.py</code> — FastAPI app
            construction; in-file{" "}
            <code className="bg-muted px-1 rounded">RequestLoggingMiddleware</code>; CORS
            middleware registration; router includes; startup logging.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/api/routes/</code> — one router per
            endpoint family (anomalies, dashboard, department_metrics, dim_stores, insights,
            metrics, series, store_metrics).
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/services/grocery.py</code> — grocery
            service functions. Each function reads via{" "}
            <code className="bg-muted px-1 rounded">settings.resolved_*_path</code>, filters
            via pandas, returns Pydantic models.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/services/economic.py</code> — macro
            service functions; reads from Postgres via SQLAlchemy.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/schemas/grocery.py</code> +{" "}
            <code className="bg-muted px-1 rounded">app/schemas/economic.py</code> — Pydantic v2
            response models.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/core/config.py</code> — pydantic-
            settings. The <code className="bg-muted px-1 rounded">resolved_*_path</code>{" "}
            properties handle the fixture-vs-live decision.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/core/logging_config.py</code> —
            structlog configurator with ExtraAdder.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/core/metrics.py</code> — custom
            Prometheus metrics on a custom registry.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/db/session.py</code> — SQLAlchemy
            engine factory.
          </li>
          <li>
            <code className="bg-muted px-1 rounded">app/fixtures/</code> — bundled canonical
            parquets, byte-identical to the ETL canonical.
          </li>
        </ul>
      </section>

      <section className="space-y-4" id="testing">
        <h2 className="text-2xl font-semibold tracking-tight">Testing</h2>
        <p>
          In the API&apos;s pytest suite, endpoint tests patch the service layer and assert on response
          shapes; this isolates them from filesystem state and makes them fast. Service-layer
          tests use small synthetic DataFrames to verify filter and pagination logic. Health-
          check tests cover the four-path live-mode contract: the data source label is{" "}
          <code className="bg-muted px-1 rounded">live</code> only when all four grocery paths
          point at readable files.
        </p>
        <p>
          The Pydantic schemas are themselves a form of test: any service function that returns
          data not matching its declared schema fails serialization, surfacing the contract
          violation immediately.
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

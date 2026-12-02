# Knot Shore Portal

[![CI](https://github.com/Caseykelly87/knot-shore-portal/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/Caseykelly87/knot-shore-portal/actions/workflows/test.yml)

**Live demo:** https://knot-shore-portal.vercel.app. This is the portal on its own, serving bundled JSON fixtures. To see the whole pipeline run end to end, see [knot-shore-platform](https://github.com/Caseykelly87/knot-shore-platform).

A Next.js 14 application with the dashboards and the documentation hub for the Knot Shore Grocery analytics platform, a fictional chain of 8 stores with 10 departments each. It reads JSON from the [`economic-data-api`](https://github.com/Caseykelly87/economic-data-api) and has six pages:

- a dashboard
- a store index, with a drilldown per store
- a department index, with a drilldown per department
- an exceptions triage table

The `/about` pages explain how the platform is built.

The portal runs in one of two modes. In **offline** mode, the default and what Vercel runs, it reads JSON responses captured from the API. In **online** mode it proxies a running API. The pages, shapers and components are the same in both modes.

## The platform

```
knot-shore-grocery-simulation-engine  ->  synthetic daily store and department data, injected anomalies
economic-data-etl                     ->  validation, canonical parquet files, nine detection rules
economic-data-api                     ->  FastAPI service over the canonical files and macro data
knot-shore-portal                     ->  this repo
```

**Where the logic lives.** Anomaly detection does not happen in the portal. Every flag, threshold and severity comes from the ETL through the API, and so does the detection-quality report. Aggregation does happen here. The shapers in `lib/` turn the API's store-day and department-day rows into:

- KPI totals
- labor and margin percentages (margin is weighted by net sales, as in the warehouse)
- period-over-period and year-over-year deltas
- store and department rankings
- trade-area summaries

Before summing department rows, the shapers drop exact duplicate rows (`lib/department-rows.ts`). The sim injects duplicated department rows as anomalies, and the API serves them as they are, so summing them as-is would count those departments twice.

## Pages

**Dashboard (`/`).** KPI cards for the whole data window: sales, transactions, active exceptions and average labor cost. Each card also has two deltas:

- **PoP** compares the latest three complete months with the three months before them.
- **YoY** compares them with the same months a year earlier.

A month counts as complete when the data reaches its last day. A comparison the data cannot fully cover shows no delta (`lib/dashboard-periods.ts`). The page also has a daily sales trend, the top stores, a severity breakdown and a trade-area comparison.

**Stores (`/stores`, `/stores/[id]`).** The index has a card per store. The drilldown shows the store's latest calendar year in the data against the year before: KPI cards, a year-over-year chart, the department mix, the top departments and the store's exceptions. It answers 404 when the id is not plain digits (`/stores/1abc` is not store 1) or is not a store in the data, and in no other case. Any other failure, such as the API being down, goes to the route's error boundary.

**Departments (`/departments`, `/departments/[id]`).** Department totals, store coverage, margin (weighted by net sales), PoP and YoY deltas, and a by-store breakdown. Duplicate rows are dropped before any of these are computed.

**Exceptions (`/exceptions`).** All 476 anomaly flags, sorted by severity, with a summary strip and filters for date, severity, store and rule. The filters live in the URL, so `/exceptions?severity=warning&store=3` reproduces the same view. Each row opens a detail sheet. Every row's description is a button, so the sheet can be opened from the keyboard too.

Descriptions are built from `lib/rule-catalog.ts`, which holds each rule's label, unit and a plain description of what it checks. A test checks the catalog against the rule ids the API accepts and against every rule id in the fixtures.

**Documentation (`/about`).** Each page covers one part of the platform:
- architecture
- decisions
- lessons
- the sim engine
- the ETL
- the API
- the portal
- detection quality
- operations

`/about/detection-quality` renders the ETL's detection report. It separates the three department rules that can be scored against the injected anomalies from the six value rules that have nothing injected to find. It shows the regression-floor verdict only next to the scope it covers.

## Quick start

Node 22 (see `engines` in `package.json`) and pnpm 9, the version CI and the Dockerfile use.

```bash
git clone https://github.com/Caseykelly87/knot-shore-portal.git
cd knot-shore-portal
pnpm install && pnpm dev
```

Open http://localhost:3000. The footer reads "Demo Mode".

To run against a live API, start [`economic-data-api`](https://github.com/Caseykelly87/economic-data-api) on port 8000, then:

```bash
API_MODE=online API_BASE_URL=http://localhost:8000 pnpm dev
```

The footer reads "Live Data". If a call to the API fails, the portal shows the fixtures, but the footer still reads "Live Data": it renders before the page's fetches return. The `upstream_unreachable` log line and the `X-Data-Source: fallback` header on the `/api/*` responses are the reliable signals. One request id follows each `/api/*` request into the API's logs.

## Operating modes

| Mode | Page fetchers | `/api/*` route handlers |
|---|---|---|
| `offline` (default) | import `fixtures/*.json` directly, so pages are prerendered at build time | answer from the matching fixture; the paginated routes apply `limit` (1 to 200, default 50), `offset` and the API's filters and return the API's `{ total, limit, offset, items }` envelope |
| `online` | call the portal's own `/api/*` routes, paging through the API's 200-row limit | proxy `API_BASE_URL` |

In online mode a route handler relays the API's status and body unchanged; a 400 for an inverted date range or a 422 is the caller's error. It serves the fixture instead, marked with `X-Data-Source: fallback`, only when the upstream cannot be reached, returns something other than JSON, or takes longer than `API_TIMEOUT_MS`. `/api/health` never falls back: it returns a 503 body that says the upstream is unreachable.

The settings are read from the environment on every call (`lib/api-mode.ts`). Set them and restart to change mode.

## Health

`/api/health` has the API's `/health` shape:

- an overall `status`;
- `grocery_pipeline`, with a `mode` (`database`, or `live`, `fixture` or `mixed` when the API serves files), the `reason` it is not on its database, `data_through`, the `last_run`, a `stale` flag, and under `datasets` the source, readability and latest date of each of the five grocery data sets;
- `macro_pipeline`, with a status and a reason.

In online mode it relays the API's body with any `*_path` field removed. In offline mode it serves `fixtures/health.json`, which is written by hand: all five data sets come from fixtures, are readable and run through 2025-12-31 where they have dates, and the macro pipeline is `not_configured` because the portal never reads macro data. The body never contains a filesystem path; `tests/api/health.test.ts` checks that.

## Refreshing the fixtures

The fixtures are captures of the API's responses. To refresh them, run the API in-process from a checkout, with that checkout's Python environment:

```bash
API_REPO=/path/to/economic-data-api /path/to/api/venv/bin/python scripts/regenerate_offline_fixtures.py
```

The script uses the API's `TestClient`, so no server needs to be running. It pages through every paginated endpoint at the full canonical window:
- 5,848 store-days
- 58,421 department rows
- 476 flags

It also captures `/dashboard-summary` for calendar 2025 and `/insights/detection-quality`. It never captures `/health`. Rerunning it against the same API commit reproduces the committed files byte for byte. `scripts/capture-fixtures.ts` does the same against a running API over HTTP. [scripts/README.md](scripts/README.md) has the verification steps.

## Frontend architecture

**Rendering.** Pages are server components. In offline mode, `/`, `/stores`, `/departments` and `/exceptions` are prerendered at build time. `/about/detection-quality`, the drilldowns and the `/api/*` routes are dynamic. Client components are used only where the browser is needed:
- charts (Recharts)
- the exceptions filter shell
- the sortable index grids
- the mode indicator
- the Mermaid diagrams on the about pages

**Data layer.** Each `lib/*-data.ts` module has two parts:
- A pure shaper that turns raw API rows into the page's view model. This is what the unit tests exercise.
- A server-only fetcher that branches on the mode.

The exceptions module is split in two (`exceptions-data.ts` and `exceptions-data-server.ts`) so client components can import the pure half without pulling in `next/headers`.

The shared pieces are:
- `rule-catalog.ts` and `anomaly-format.ts`: rule labels, units and descriptions
- `department-rows.ts`: dropping duplicate rows
- `dashboard-periods.ts`: comparison periods
- `pagination.ts`: pages through the API by the rows received, and takes a fallback page as the whole result
- `dim-stores-fetch.ts`
- `proxy-route.ts`: the factory behind every `/api/*` handler
- `errors.ts`: `NotFoundError`

**State.** There is no state library. The exceptions filters live in the URL (`lib/use-exceptions-filters.ts`). The drilldowns read their id from the route, and the dashboard derives its window from the first and last dates in its data. Index sort order is local component state.

**Components** are grouped by feature under `components/` (dashboard, stores, store-drilldown, departments, exceptions, about). The shadcn-derived primitives are in `components/ui/`.

**Typography and diagrams.** DM Sans, Libre Baskerville and Playfair Display are self-hosted from their `@fontsource` npm packages through `next/font/local`, so `pnpm build` never contacts a font CDN. Mermaid is an exact-pinned dependency, loaded with a dynamic import on the about pages only, and rendered in strict mode. Each diagram has an `aria-label` and a collapsible copy of its source.

**Accessibility.** The markup is semantic: real tables, labelled filters and headings in order. The sheets and selects come from Radix-style primitives with keyboard support. Exception rows can be opened from the keyboard. There is no automated accessibility check and no formal audit, and charts are not readable by a screen reader beyond their surrounding text.

## Logging and metrics

The portal logs through pino. Logs are pretty-printed on a TTY and JSON otherwise; `LOG_FORMAT` and `LOG_LEVEL` override this.

Every `/api/*` request gets a request id:
- An incoming `X-Request-ID` is accepted only when it is a canonical UUID; otherwise the portal mints one.
- The id is bound to the request's log lines, forwarded to the API in online mode, and echoed on the response.

`/api/metrics` serves Prometheus text. The portal's own metrics are:

| Metric | Type | Labels |
|---|---|---|
| `portal_requests_total` | counter | `route`, `mode`, `status_code` |
| `portal_request_duration_seconds` | histogram | `route`, `mode` |
| `portal_upstream_unreachable_total` | counter | none; counts every online call that could not reach the API |

The default Node.js process metrics are served alongside them.

The registry is kept on `globalThis` because Next.js bundles each route separately. On a serverless host each instance has its own counters, so the numbers mean something only in the container deployment. The endpoint is unauthenticated; keep it inside a trusted network.

## Testing

```bash
pnpm lint && pnpm tsc --noEmit && pnpm test && pnpm build
```

This is the same sequence CI runs (`.github/workflows/test.yml`, Node 22, pnpm 9). The suite is Vitest with jsdom and Testing Library; [__TESTING_NOTES.md](__TESTING_NOTES.md) describes its conventions.

The tests that matter most are:
- **Shapers**, with hand-computed expectations.
- **The contract test** (`tests/contract/api-portal-contract.test.ts`). It runs the captured fixtures through every shaper and pins the canonical values: 476 flags, $456,705,957.38 net sales for both years, $231,189,103.51 for 2025, and $37,275,001.50 for store 1 in 2025. It also checks the portal's totals against the API's own `/dashboard-summary`, and checks that the detection report describes the same dataset as the flags.
- **Business rules**, with one test file per rule:
  - comparison periods (`dashboard-periods.test.ts`)
  - duplicate department rows (`department-rows.test.ts`)
  - every rule's rendered description (`anomaly-format.test.ts`)
  - the rule catalog against the API's accepted list (`rule-catalog.test.ts`)
  - health (`tests/api/health.test.ts`)
- **Route handlers**: every `/api/*` route in offline mode, online success, online failure, timeout, 400 pass-through and request-id handling. Offline, the three paginated routes are also tested against the fixtures for `limit`, `offset`, each filter, the 200-row cap and the 422 and 400 answers.
- **Online fetchers**, run against a fake upstream that enforces the 200-row limit or reports a fallback.
- **The detection-quality page**, which must show the verdict only with its scope and must never present an overall accuracy figure.
- **Anchor links**: every link from one about page to a decision, lesson or operations item must point at an anchor that exists.

Not tested: chart rendering, browser end-to-end flows and visual regressions.

## Deployment

**Vercel.** This is the public demo. `vercel.json` pins the install and build commands, and `engines.node` selects Node 22. The project runs with `API_MODE=offline` and needs no other settings. To go online, set `API_MODE=online` and `API_BASE_URL` once an API is deployed.

**Docker.** The `Dockerfile` builds Next.js standalone output on `node:22-alpine` with pnpm 9.15.9 and runs it as a non-root user. The orchestration repo's compose stack uses this image.

The mode is chosen when the image is built, because offline mode prerenders pages from the fixtures at build time. `API_MODE` is a build argument and defaults to `offline`. An image built in offline mode keeps serving the demo pages whatever `API_MODE` it is started with, so build the online image with the argument:

```bash
# offline demo image
docker build -t knot-shore-portal .
docker run --rm -p 3000:3000 knot-shore-portal

# image that proxies an API
docker build --build-arg API_MODE=online -t knot-shore-portal:online .
docker run --rm -p 3000:3000 -e API_BASE_URL=http://api:8000 knot-shore-portal:online
```

`scripts/smoke_test_container.sh` builds the image, starts it in offline mode, waits for `/api/health` and calls four endpoints.

### Environment variables

Every setting is listed in [.env.example](.env.example).

| Variable | Default | Meaning |
|---|---|---|
| `API_MODE` | `offline` | `offline` serves the bundled fixtures; `online` proxies the API. Also a Docker build argument, see Deployment. |
| `API_BASE_URL` | `http://localhost:8000` | Upstream API, online mode only. |
| `API_TIMEOUT_MS` | `10000` | How long a proxied call may take before the fixture fallback is served. |
| `LOG_LEVEL` | `info` | `trace`, `debug`, `info`, `warn`, `error`, `fatal`. |
| `LOG_FORMAT` | pretty on a TTY, else json | `pretty` or `json`. |
| `PORT` | `3000` | Port for the standalone server. |
| `HOSTNAME` | `0.0.0.0` in the Docker image | Interface for the standalone server. |
| `NEXT_TELEMETRY_DISABLED` | `1` in the Docker image | Next.js telemetry. |
| `API_REPO` | unset | Read only by `scripts/regenerate_offline_fixtures.py`: path to an API checkout. |

## Tech stack

Next.js 14 (App Router), TypeScript (strict), Tailwind 3 with shadcn-style primitives on base-ui, Recharts 2, Mermaid 11, pino, prom-client, Vitest, pnpm 9.

## How this was built

I built this project with AI coding assistance. I set the direction, made the design decisions and am responsible for the result.

## Adjacent repositories

- [`knot-shore-grocery-simulation-engine`](https://github.com/Caseykelly87/Knot-shore-grocery-simulation-engine): generates the synthetic data. See [`/about/sim-engine`](app/about/sim-engine/page.tsx).
- [`economic-data-etl`](https://github.com/Caseykelly87/economic-data-etl): validates the sim output, writes the canonical files and runs detection; also runs the macro pipeline. See [`/about/etl`](app/about/etl/page.tsx).
- [`economic-data-api`](https://github.com/Caseykelly87/economic-data-api): the service this portal proxies in online mode. See [`/about/api`](app/about/api/page.tsx).
- [`knot-shore-platform`](https://github.com/Caseykelly87/knot-shore-platform): runs the four services together with `docker compose up`. See [`/about/architecture`](app/about/architecture/page.tsx).

## License

MIT

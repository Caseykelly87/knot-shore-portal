# Knot Shore Portal

[![CI](https://github.com/Caseykelly87/knot-shore-portal/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/Caseykelly87/knot-shore-portal/actions/workflows/test.yml)

**Live demo:** https://knot-shore-portal.vercel.app. It runs in live mode on Vercel and reads the API at https://economic-data-api-kuxs3i5udq-uc.a.run.app (Google Cloud Run, which scales to zero, so the first request can take a few seconds). The API reads a Neon Postgres database that a daily GitHub Actions job in [knot-shore-platform](https://github.com/Caseykelly87/knot-shore-platform) loads (11:23 UTC). If the API or the database is unavailable, the portal falls back to its bundled fixtures and says so on the page.

A Next.js 14 application with the dashboards and the documentation hub for the Knot Shore Grocery analytics platform, a fictional chain of 8 stores with 10 departments each. It reads JSON from the [`economic-data-api`](https://github.com/Caseykelly87/economic-data-api) and has six pages:

- a dashboard
- a store index, with a drilldown per store
- a department index, with a drilldown per department
- an exceptions triage table

The `/about` pages explain how the platform is built.

The portal runs in one of two modes. In **offline** mode, the default when `API_MODE` is unset, it reads JSON responses captured from the API. In **online** mode, which the Vercel deployment runs, its pages read the API's summary endpoints and are cached until the daily pipeline asks for a refresh. The pages and components are the same in both modes.

## The platform

```
knot-shore-grocery-simulation-engine  ->  synthetic daily store and department data, injected anomalies
economic-data-etl                     ->  validation, canonical parquet files, nine detection rules
economic-data-api                     ->  FastAPI service over the canonical files and macro data
knot-shore-portal                     ->  this repo
```

**Where the logic lives.** Anomaly detection does not happen in the portal. Every flag, threshold and severity comes from the ETL through the API, and so does the detection-quality report. In online mode the API also does the aggregation, in its `/summary/*` endpoints. In offline mode the shapers in `lib/` do the same aggregation over the captured store-day and department-day rows, turning them into:

- KPI totals
- labor and margin percentages (margin is weighted by net sales, as in the warehouse)
- period-over-period and year-over-year deltas
- store and department rankings
- trade-area summaries

Before summing department rows, the shapers drop exact duplicate rows (`lib/department-rows.ts`). The sim injects duplicated department rows as anomalies, and the API's row endpoints serve them as they are, so summing them as-is would count those departments twice. The API's summaries apply the same rule, and on the frozen 2024 to 2025 window both modes give the same figures (`tests/contract/summary-contract.test.ts`, and `tests/contract/live-api-parity.test.ts` against a running API).

**Freshness on every data page.** Each data page shows where its numbers came from (live database, API fixtures or portal fixtures), the latest business date in them, a stale badge when the data is more than two days behind today's date in America/Chicago (judged each time the page is rendered, at least hourly), and a note when the page fell back to the portal's fixtures because the API could not be reached. The line is rendered from the page's own data (`components/DataFreshness.tsx`), so it is true for that page. The footer only shows the configured mode, "Demo Mode" or "Live Mode": it is rendered by the root layout before a page has read its data.

## Pages

**Dashboard (`/`).** KPI cards for the whole data window: sales, transactions, active exceptions and average labor cost. Each card also has two deltas:

- **PoP** compares the latest three complete months with the three months before them.
- **YoY** compares them with the same months a year earlier.

A month counts as complete when the data reaches its last day. A comparison the data cannot fully cover shows no delta (`lib/dashboard-periods.ts`). The page also has a daily sales trend, the top stores, a severity breakdown and a trade-area comparison.

**Stores (`/stores`, `/stores/[id]`).** The index has a card per store. The drilldown shows the store's latest calendar year in the data against the year before ("Calendar 2025", or the months covered when the year is not complete): KPI cards, a year-over-year chart, the department mix, the top departments and the store's exceptions. It answers 404 when the id is not plain digits (`/stores/1abc` is not store 1) or is not a store in the data, and in no other case. Online, the id is checked against the API's `/dim-stores` before the store's summary is requested, and a 404 or 422 for the store is also a 404. An API that cannot be reached is not a 404: the page falls back to the fixtures and says so.

**Departments (`/departments`, `/departments/[id]`).** Department totals, store coverage, margin (weighted by net sales; online, the API's figure), PoP and YoY deltas, and a by-store breakdown. Duplicate rows are dropped before any of these are computed. Online, the index reads `/summary/departments` and the drilldown `/summary/departments/{id}`; a 404 or 422 for the id is a 404.

**Exceptions (`/exceptions`).** Every anomaly flag (476 in the bundled fixtures), sorted by severity, with a summary strip and filters for date, severity, store and rule. The filters live in the URL, so `/exceptions?severity=warning&store=3` reproduces the same view. Each row opens a detail sheet. Every row's description is a button, so the sheet can be opened from the keyboard too. A short note above the table says what the rows are: the simulator plants known faults on purpose (a department's cost of goods set to 5% of its sales or above them, a department row dropped or repeated, department sales that do not add up to the store total) so the detection rules have something to catch, and the value rules flag ordinary days at the edges of normal variation. It links to `/about/detection-quality` and puts the count in proportion: flags per 100 store-days, counted from the first flag to the last for every store with a flag. A gross margin row describes the store-day's most extreme department margin; the flag does not record which department. Online, the API returns at most the newest 1,000 flags; when there are more (`truncated: true`), a notice above the table gives both numbers and says the counts and filters cover the returned flags only. An answer without `truncated` is read as complete.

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

`/about/detection-quality` renders the ETL's detection report. The report evaluates the fixed 2024 to 2025 reference window and is not refreshed by the daily pipeline; the page says so, and when the data runs past that window it says the other pages run through the data-through date. It separates the three department rules that can be scored against the injected anomalies from the six value rules that have nothing injected to find. It shows the regression-floor verdict only next to the scope it covers.

## Quick start

Node 22 (see `engines` in `package.json`) and pnpm 9, the version CI and the Dockerfile use.

```bash
git clone https://github.com/Caseykelly87/knot-shore-portal.git
cd knot-shore-portal
pnpm install && pnpm dev
```

Open http://localhost:3000. The footer reads "Demo Mode" and every data page says "Source: Portal fixtures".

To run against an API, start [`economic-data-api`](https://github.com/Caseykelly87/economic-data-api) on port 8000, then build and start the portal in online mode (in `pnpm dev` nothing is cached, so the caching described below only shows in a production build):

```bash
API_MODE=online API_BASE_URL=http://localhost:8000 pnpm build
API_MODE=online API_BASE_URL=http://localhost:8000 REVALIDATE_SECRET=some-local-secret pnpm start
```

The footer reads "Live Mode". Each data page says "Source: Live database" when the API is reading its database, "Source: API fixtures" when the API is serving its own bundled files, and "Source: Portal fixtures" with a note when the portal could not reach the API.

## Operating modes

| Mode | Page loaders | `/api/*` route handlers |
|---|---|---|
| `offline` (default) | import `fixtures/*.json` directly, so pages are prerendered at build time | answer from the matching fixture; the paginated routes apply `limit` (1 to 200, default 50), `offset` and the API's filters and return the API's `{ total, limit, offset, items }` envelope |
| `online` | call the API at `API_BASE_URL` directly and cache the validated results with `unstable_cache` | proxy `API_BASE_URL` with `no-store`, for external callers |

The settings are read from the environment on every call (`lib/api-mode.ts`). Set them and restart to change mode.

### Online mode: cached pages and on-demand revalidation

Page loaders (`lib/*-data.ts`) call the API's aggregate endpoints, at most two per page:

| Page | Upstream requests |
|---|---|
| `/` | `/summary/dashboard` |
| `/stores` | `/summary/stores` |
| `/stores/[id]` | `/dim-stores` and `/summary/stores/{id}`, in parallel |
| `/departments` | `/summary/departments`, `/dim-stores` |
| `/departments/[id]` | `/summary/departments/{id}` |
| `/exceptions` | `/summary/exceptions` |
| `/about/detection-quality` | `/insights/detection-quality`, `/freshness` |

`tests/lib/page-upstream-budget.test.ts` holds every page to at most five. What is cached is the validated result, not the raw response (`lib/upstream.ts`): the fetch, the JSON parse and a shape check per endpoint (`lib/summary-validate.ts`) run inside `unstable_cache` under one tag, `knot-shore-data`. A malformed or wrong-shape body throws and is never stored, and an answer the API served from its own fixtures is used for that render only. `/`, `/stores`, `/departments`, `/exceptions`, `/about/detection-quality` and the 18 drilldowns (`/stores/1` to `/stores/8`, `/departments/1` to `/departments/10`, from `generateStaticParams`) are prerendered at build time, served from the cache until the tag is revalidated, and rendered again at least hourly (`revalidate = 3600`) from the cached results, which makes no API call and keeps the stale badge true. Any other drilldown id is rendered on request and answers 404. Repeat visits make no upstream calls.

**Revalidation.** `POST /api/revalidate` with `Authorization: Bearer $REVALIDATE_SECRET` checks the API and clears the tag with `revalidateTag()`; it does not render pages. The daily pipeline job calls it once its run row is final, and it **must** check the status, not only that the call returned:

| Status | Body | Meaning, and what the job must do |
|---|---|---|
| 200 | `{"revalidated": true, "tag": "knot-shore-data", "data_through": "YYYY-MM-DD"}` | tag cleared; now warm and check the pages (below) |
| 502 | `{"revalidated": false, "reason": "upstream_unavailable"}` | the API's `/freshness` could not be read within 15 seconds, or was not a freshness answer; cached pages kept; fail |
| 409 | `{"revalidated": false, "reason": "run_in_progress"}` | the API's latest run is still `running`; call again when it is final |
| 409 | `{"revalidated": false, "reason": "upstream_serving_fixtures"}` | the API is serving its bundled files, not its database; cached pages kept; fail |
| 401 | `{"detail": "Unauthorized"}` | missing or wrong token (compared in constant time; never logged or echoed) |
| 503 | `{"detail": "Revalidation is disabled: REVALIDATE_SECRET is not set."}` | the route is disabled |

**Warming, required.** After a 200 the job **must** request each page in `PAGES_TO_WARM` (`lib/warm-pages.ts`): `/`, `/stores`, `/departments`, `/exceptions`, `/about/detection-quality`, then `/stores/1` to `/stores/8` and `/departments/1` to `/departments/10`, 23 pages in all. The paths are literal strings in that array, so a script can read them from the source with `sed -n '/PAGES_TO_WARM/,/]/p' lib/warm-pages.ts | grep -o '"/[^"]*"'`. Each page **must** answer 200 with `data-source="database"` and `data-through="<the data_through from the 200>"` in its HTML; retry a page a few times over about a minute, then fail the job. This renders the pages while the API is awake (otherwise the first visitor renders them, possibly after the API has scaled to zero, and gets the fixture fallback) and catches a page that fell back. For example:

```bash
code=$(curl -sS -o revalidate.json -w '%{http_code}' -X POST \
  -H "Authorization: Bearer $REVALIDATE_SECRET" "$PORTAL_URL/api/revalidate")
[ "$code" = 200 ] || exit 1
expected=$(jq -r .data_through revalidate.json)
pages=$(sed -n '/PAGES_TO_WARM/,/]/p' lib/warm-pages.ts | grep -o '"/[^"]*"' | tr -d '"')
for path in $pages; do
  for attempt in 1 2 3 4 5 6; do
    html=$(curl -fsS "$PORTAL_URL$path") &&
      grep -q 'data-source="database"' <<<"$html" &&
      grep -q "data-through=\"$expected\"" <<<"$html" && break
    [ "$attempt" = 6 ] && exit 1
    sleep 10
  done
done
```

The route reads `/freshness` first because Next 14.2 discards a page as soon as its tag is revalidated: there is no older copy left to serve if the next render fails, so revalidating into an outage would swap good pages for fallback ones.

**Time bound.** One page load may wait on the API for at most 7 seconds in total, across all its requests, and each request for at most `API_PAGE_TIMEOUT_MS` (5 seconds by default, capped at 7). A page against an API that does not answer is rendered from the fixtures in about 5 seconds, so a render stays under 8 seconds.

**Busy database.** The API answers 503 with `Retry-After` when its database is reachable but busy. The loader waits as asked and tries once more if that still fits the 7-second budget. A refusal is never cached.

**Failure behaviour.** If the API cannot be reached, answers with an error (including a second 503) or sends a body the portal does not recognise, the page is built from the portal's fixtures, says so on the page, and is not kept: it is rendered again from the API within the hour (the hourly ceiling; usually after 5 minutes, which Next applies to every page except `/` on `next start`, where 14.2.35 records the time under `/index` and reads it under `/`), and at the next revalidation. The job's warming check makes such a page visible right away. This also covers a build with no API reachable: the build succeeds and the pages correct themselves. An unknown drilldown id is still a 404. A page that has not been revalidated never reaches the API, so an outage does not affect it.

The `/api/*` proxy routes keep their behaviour for external callers: they relay the API's status and body, and serve the offline answer to the same query (limit, offset and filters applied), marked `X-Data-Source: fallback`, only when the API cannot be reached, returns something other than JSON, or takes longer than `API_TIMEOUT_MS`. `/api/health` never falls back: it returns a 503 body that says the upstream is unreachable. One request id follows each `/api/*` request into the API's logs.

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

**Rendering.** Pages are server components. In both modes, `/`, `/stores`, `/departments`, `/exceptions`, `/about/detection-quality` and the eight store and ten department drilldowns are prerendered at build time; the `/api/*` routes are dynamic. Client components are used only where the browser is needed:
- charts (Recharts)
- the exceptions filter shell
- the sortable index grids
- the mode indicator
- the Mermaid diagrams on the about pages

**Data layer.** Each `lib/*-data.ts` module has three parts:
- A pure shaper that turns the fixture rows into the page's view model.
- A pure mapper from the API's summary response to the same view model.
- A server-only loader that goes through `lib/page-data.ts`, which picks the source: the fixtures offline, the API online with a fallback to the fixtures, and the page's freshness either way.

The exceptions module is split in two (`exceptions-data.ts` and `exceptions-data-server.ts`) so client components can import the pure half without pulling in server-only modules.

The shared pieces are:
- `rule-catalog.ts` and `anomaly-format.ts`: rule labels, units and descriptions
- `department-rows.ts`: dropping duplicate rows
- `dashboard-periods.ts`: comparison periods
- `upstream.ts`: the cached, time-bounded API client and the shared cache tag
- `summary-validate.ts`: the shape check for each API response, run before it is cached
- `page-data.ts`: source selection, fallback and the fixture freshness
- `data-source-state.ts`: the page freshness model and how the API's freshness block maps onto it
- `summary-types.ts`: the API's summary response shapes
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

The registry is kept on `globalThis` because Next.js bundles each route separately. On a serverless host each instance has its own counters, so the numbers mean something only in the container deployment. The endpoint is unauthenticated and, on the Vercel deployment, public on purpose, as the API's `/metrics` is: this is a demo over synthetic data, and the metrics hold request counts, latencies and Node.js process figures, nothing about visitors. A deployment that serves real data should keep it behind a proxy or on a private network.

## Testing

```bash
pnpm lint && pnpm tsc --noEmit && pnpm test && pnpm build
pnpm test:coverage
```

These are the steps CI runs (`.github/workflows/test.yml`, Node 22, pnpm 9). `pnpm test:coverage` runs the suite with `@vitest/coverage-v8` over `lib/` and `app/api/` and fails below 90% lines, statements, branches or functions (`vitest.config.ts`); pages and components are covered by render tests but not measured. A second CI job runs install, lint, type-check and the tests on Windows. The suite is Vitest with jsdom and Testing Library; [__TESTING_NOTES.md](__TESTING_NOTES.md) describes its conventions.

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
- **Online loaders**, run against hand-written summary responses that reach into 2026: the requests each page makes and their count, the mapping to the view model, not-found answers, the fallback to the fixtures, and the time budget against an API that never answers (`tests/lib/page-upstream-budget.test.ts`).
- **The revalidate route**: disabled without a secret, 401 for a missing or wrong token, the secret never in a response or a log line, and the cache left alone when the API is down, serving fixtures or mid-run.
- **Freshness on every data page** (`tests/app/data-pages-freshness.test.tsx`), offline and after a fallback.
- **Prerendering and warming**: every data page and drilldown re-renders hourly, the drilldowns are built for all eight stores and ten departments (`tests/app/drilldown-prerender.test.ts`), and the warm list, read from the source the way the platform reads it, holds the five pages and every drilldown (`tests/lib/warm-pages.test.ts`).
- **The exceptions page** (`tests/app/exceptions-page.test.tsx`): the note on what the rows are, the flags per 100 store-days, and the notice when the API returned only the newest flags.
- **The detection-quality page**, which must show the verdict only with its scope and must never present an overall accuracy figure.
- **Anchor links**: every link from one about page to a decision, lesson or operations item must point at an anchor that exists.

Not tested: chart rendering, browser end-to-end flows and visual regressions.

## Deployment

**Vercel.** The public demo runs here. `vercel.json` pins the install and build commands, and `engines.node` selects Node 22. The project runs in online mode, with `API_MODE=online`, `API_BASE_URL` set to the API on Cloud Run and `REVALIDATE_SECRET` shared with the daily pipeline job in the platform repo. Without `API_MODE`, the project builds in offline mode and serves the bundled fixtures with no other settings.

Pages are served from Vercel's cache and rendered again only after that job calls `/api/revalidate`.

**Docker.** The `Dockerfile` builds Next.js standalone output on `node:22-alpine` with pnpm 9.15.9 and runs it as a non-root user. The orchestration repo's compose stack uses this image.

The mode is chosen when the image is built, because offline mode prerenders pages from the fixtures at build time. `API_MODE` is a build argument and defaults to `offline`. An image built in offline mode keeps serving the demo pages whatever `API_MODE` it is started with, so build the online image with the argument:

```bash
# offline demo image
docker build -t knot-shore-portal .
docker run --rm -p 3000:3000 knot-shore-portal

# image that reads an API
docker build --build-arg API_MODE=online -t knot-shore-portal:online .
docker run --rm -p 3000:3000 -e API_BASE_URL=http://api:8000 -e REVALIDATE_SECRET=... knot-shore-portal:online
```

An online image built without the API reachable prerenders its pages from the fixtures with a 5-minute lifetime, so once the container can reach the API the pages are rendered from it.

`scripts/smoke_test_container.sh` builds the image, starts it in offline mode, waits for `/api/health` and calls four endpoints.

### Environment variables

Every setting is listed in [.env.example](.env.example).

| Variable | Default | Meaning |
|---|---|---|
| `API_MODE` | `offline` | `offline` serves the bundled fixtures; `online` reads the API. Also a Docker build argument, see Deployment. |
| `API_BASE_URL` | `http://localhost:8000` | Upstream API, online mode only. |
| `API_PAGE_TIMEOUT_MS` | `5000` | How long one page-loader request to the API may take; capped at the 7-second page budget. |
| `API_TIMEOUT_MS` | `10000` | How long a call through an `/api/*` proxy route may take before the fixture fallback is served. |
| `REVALIDATE_SECRET` | unset | Bearer token for `POST /api/revalidate`; the route answers 503 while it is unset. |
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
- [`economic-data-api`](https://github.com/Caseykelly87/economic-data-api): the service this portal reads in online mode. See [`/about/api`](app/about/api/page.tsx).
- [`knot-shore-platform`](https://github.com/Caseykelly87/knot-shore-platform): runs the four services together with `docker compose up`. See [`/about/architecture`](app/about/architecture/page.tsx).

## License

MIT

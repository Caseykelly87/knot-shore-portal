# Portal Testing Notes

How this repository's test suite is organized and what a good test means
here. Written for whoever extends the suite next.

The portal is the last stage of the pipeline: the sim engine writes daily
CSV files, the ETL turns them into canonical files, the API serves them,
and the portal shapes the API's responses into pages. The conventions
below are shared with the upstream repositories.

## Tools

Vitest with the jsdom environment, `@testing-library/react` for
components and `@testing-library/jest-dom` matchers. Interaction uses
`fireEvent`; `@testing-library/user-event` is not a dependency. API
responses come from the captured fixtures under `fixtures/`, and online
paths are exercised by stubbing `fetch` with `vi.stubGlobal` (no `msw`).
CI runs `pnpm lint`, `pnpm tsc --noEmit`, `pnpm vitest run` and
`pnpm build` on Node 22 with pnpm 9.

## What a good test is

Tests fall into three categories:

- **Business-correctness:** asserts a value computed independently of the
  implementation: a total reduced by hand, a period a person would name
  ("Q4 2025 against Q3 2025"), a sentence an operator reads. For a
  component, the rendered text or link, not merely that it mounted.
- **Structural:** asserts shape but not values. A floor, not enough for
  hot-path code.
- **Ceremony:** runs code and checks nothing. Not wanted.

Two techniques recur. Expected values are derived from the input, not
snapshotted from the output. And invariants are cross-checked at another
grain: per-store sales must sum to the dashboard total; department sales,
after dropping exact duplicates, must reconcile with store sales; the
detection report's flag count must equal the anomaly fixture's.

## Where the important tests are

**Business rules, one file each:**

- `dashboard-periods.test.ts`: what Recent, PoP and YoY mean (the latest
  three complete months, the three before, the same months a year
  earlier), windows that end mid-month, and windows with no prior year.
- `department-rows.test.ts`: exact duplicate department rows are counted
  once by every shaper that sums them.
- `anomaly-format.test.ts`: one rendered sentence per detection rule.
- `rule-catalog.test.ts`: the catalog matches the rule ids the API
  accepts and every rule id in the fixtures.
- `tests/api/health.test.ts`: honest offline health, no filesystem path
  in any mode, upstream status passed through.

**Shapers:** `dashboard-data`, `store-data`, `stores-index-data`,
`department-data`, `departments-index-data` and `exceptions-data` each
have a test file with small inline fixtures and hand-computed
expectations.

**The contract test** (`tests/contract/api-portal-contract.test.ts`) runs
the captured fixtures through every shaper and pins the canonical values:
5,848 store-days, 476 flags (69 critical, 272 warning, 135 info) across
all nine rules, $456,705,957.38 net sales for both years and $37,275,001.50
for store 1 in 2025. It reconciles the portal's 2025 totals with the
API's own `/dashboard-summary` and checks the detection report describes
the same dataset as the flags. When the canonical is regenerated, this is
the file whose failures name every number that moved.

**Route handlers:** `tests/api/proxy-route.test.ts` covers all seven
`/api/*` routes built from `makeProxyRoute`: offline fixture, online
success, online failure (fixture fallback, or the 503 body for health),
timeout, 400 pass-through and request-id validation.
`tests/api/offline-pagination.test.ts` and `tests/lib/offline-query.test.ts`
cover the offline answers of the three paginated routes: the API's envelope,
`limit` capped at 200, `offset`, the date, store, department, severity and
rule filters, and the 422 and 400 responses.

**Online loaders:** `dashboard-data-online.test.ts`,
`stores-data-online.test.ts`, `departments-data-online.test.ts`,
`exceptions-data-online.test.ts` and `detection-quality-data.test.ts` run
each loader against hand-written summary responses
(`tests/support/summary-samples.ts`, a window that reaches into 2026): the
exact requests, the mapping to the view model, 404 and 422 as not found, and
the fallback to the fixtures, which must equal the offline result apart from
the source line. `page-upstream-budget.test.ts` holds every page to at most
five requests, all cached under the data tag, and checks with fake timers
that a page stops waiting on an API that never answers within the 7 second
budget, and that a busy database (503 with `Retry-After`) does not break
either limit. `upstream.test.ts` and `page-data.test.ts` cover the client
(including the single retry after a busy answer) and the source selection
underneath.

**Revalidation:** `tests/api/revalidate.test.ts` covers the 503 without a
secret, 401 for a missing or wrong token, the secret never appearing in a
response or log line, the cache left alone when the API is down, serving
fixtures or mid-run, and that a render after the route has returned reads
fresh data from the API (through a stand-in for Next's cache that drops
tagged entries on revalidateTag).

**What is cached:** `upstream.test.ts` and `summary-validate.test.ts` run the
loaders through a stand-in for `unstable_cache` and check that a malformed or
wrong-shape 200, or an answer the API served from its own fixtures, is used
once and not kept. `data-source-state.test.ts` pins the stale rule against the
Chicago date; `static-pages-revalidate.test.ts` the hourly re-render.

**Frozen-window parity:** `tests/contract/summary-contract.test.ts` checks the
offline figures against the values the API contract publishes for its bundled
files. `tests/contract/live-api-parity.test.ts` builds every page online and
offline and compares them; it runs only with `PARITY_API_BASE_URL` set to a
running API (fixture mode is enough) and is skipped otherwise.

**Pages:** `about-detection-quality.test.tsx` checks the verdict is only
shown with its scope and that no overall accuracy figure appears;
`drilldown-errors.test.tsx` checks a drilldown answers 404 only for an id
that is not in the data, and `drilldown-id-parsing.test.tsx` that an id which
is not plain digits (`1abc`, `1e3`, `-1`) answers 404 without a lookup; `drilldown-status.test.ts` checks no
`loading.tsx` sits on or above a drilldown, which would turn the 404 into a
200; `data-pages-freshness.test.tsx` checks every data page shows its source
and data-through date, offline and after a fallback; `about-anchor-links.test.ts` checks every link to
a decision, lesson or operations item points at an anchor that exists.
`drilldown-prerender.test.ts` checks the drilldowns are built for every store
and department, and `tests/lib/warm-pages.test.ts` reads the warm list from the
source the way the platform does.

`pnpm test:coverage` measures `lib/` and `app/api/` and fails below 90% on any
of lines, statements, branches or functions (`vitest.config.ts`). Branch
coverage sits closest to the floor, so a change that adds untested branches
there is the one likely to trip it.

## Conventions

- Import route handlers statically at the top of the file. They read
  `API_MODE` and `API_BASE_URL` per request, so no per-test re-import is
  needed, and the fixture parse happens at collection time, outside any
  test timeout. Mutate the environment with `vi.stubEnv` and `fetch` with
  `vi.stubGlobal`, and undo both in `afterEach`.
- Shaper tests build their own small inputs inline; only the contract
  test and the fixture-loader test read the full fixtures.
- A test that pins a canonical number says in a comment what the number
  is, so a regeneration diff is readable.

## Known weak areas

- Charts and most presentational components have no rendering tests;
  assertions on Recharts SVG are brittle, so the data they draw is
  asserted at the shaper instead.
- `logger.test.ts` and `metrics.test.ts` each keep one structural test
  (the logger's methods exist, the registry exports Prometheus text).
  Observability is not a data hot path; the other tests in those files
  assert behaviour.
- Next's caching itself (static pages, tag revalidation, the 5 minute
  fallback lifetime) is not covered by the suite; it was checked by hand
  against a production build and a stub API, as the README describes.
- No browser end-to-end tests and no visual regression tests.

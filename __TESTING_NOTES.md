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

**Online fetchers:** `stores-index-data-online.test.ts`,
`department-data-online.test.ts` and `pagination.test.ts` run against a
fake upstream that enforces the 200-row limit, returns short pages, fails
partway, or reports a fallback.

**Pages:** `about-detection-quality.test.tsx` checks the verdict is only
shown with its scope and that no overall accuracy figure appears;
`drilldown-errors.test.tsx` checks a drilldown answers 404 only for an id
that is not in the data, and `drilldown-id-parsing.test.tsx` that an id which
is not plain digits (`1abc`, `1e3`, `-1`) answers 404 without a lookup; `drilldown-status.test.ts` checks no
`loading.tsx` sits on or above a drilldown, which would turn the 404 into a
200; `about-anchor-links.test.ts` checks every link to
a decision, lesson or operations item points at an anchor that exists.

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
- The online page fetchers for the dashboard and exceptions are covered
  only through the shared pagination and dim-stores helpers, not end to
  end.
- No browser end-to-end tests and no visual regression tests.

# Portal Testing Notes

How this repository's test suite is organized and what a good test means
here. Written for whoever extends the suite next.

The portal is the last stage of the pipeline: the sim engine writes daily
CSV files, the ETL turns them into canonical files, the API serves them,
and the portal maps the API's summary responses into pages. The portal
computes no aggregate of its own, so most tests here are about mapping,
caching, fallback and the files offline mode replays. The conventions
below are shared with the upstream repositories.

## Tools

Vitest with the jsdom environment, `@testing-library/react` for
components and `@testing-library/jest-dom` matchers. Interaction uses
`fireEvent`; `@testing-library/user-event` is not a dependency. Offline
pages replay the API snapshots under `fixtures/api-snapshots`, the
`/api/*` routes serve the row fixtures under `fixtures/`, and online
paths are exercised by stubbing `fetch` with `vi.stubGlobal` (no `msw`).
CI runs `pnpm lint`, `pnpm tsc --noEmit`, `pnpm api-types:check`,
`pnpm chain-pages:check`, `pnpm test:coverage` and `pnpm build` on Node 22
with pnpm 9.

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
grain: the detection report's flag count must equal the anomaly
fixture's, and the snapshot manifest's ids must equal the ids in the
stores and departments responses.

## Where the important tests are

**Business rules, one file each:**

- `dashboard-periods.test.ts`: the proportional change between two
  periods, and no change without a baseline. The API chooses the periods.
- `anomaly-format.test.ts`: one rendered sentence per detection rule.
- `rule-catalog.test.ts`: the catalog matches the rule ids the API
  accepts and every rule id in the fixtures.
- `tests/api/health.test.ts`: honest offline health, no filesystem path
  in any mode, upstream status passed through.

**Snapshots and generated files:** `api-snapshots.test.ts` checks every
file in `fixtures/api-snapshots` against its manifest entry (size and
SHA-256), that nothing is unlisted, and that the manifest's ids are the ids
in the stores and departments responses. `api-snapshot-loaders.test.ts`
loads each one, and answers not found for an id the snapshots lack.
`chain-pages.test.ts` checks that `lib/generated/chain-ids.ts` and
`lib/warm-pages.ts` are what `scripts/generate-chain-pages.ts` writes from
the snapshots, and that the literal warm list equals the list derived from
the ids.

**The contract test** (`tests/contract/api-portal-contract.test.ts`) answers
the exceptions page's queries from the snapshot on the frozen window: the
newest 1,000 of 1,289 flags (117 critical, 632 warning, 251 info in those
1,000) across all nine rules and every store, in the API's order, and checks
that `fixtures/anomalies.json` holds all 1,289 flags with the snapshot's rows
as its newest. It also checks the detection report describes the same
dataset as the flags. `exceptions-data-offline.test.ts` runs the offline and
fallback page on the real fixtures with dates before 2024-06-08, where the
snapshot alone holds no flags.
`exceptions-data.test.ts` covers the offline query (filters, window counts,
paging) with small inline inputs, and `exceptions-query.test.ts` the
mapping from the URL to the API query.

**Route handlers:** `tests/api/proxy-route.test.ts` covers all seven
`/api/*` routes built from `makeProxyRoute`: offline fixture, online
success, online failure (fixture fallback, or the 503 body for health),
timeout, 400 pass-through and request-id validation.
`tests/api/proxy-outage.test.ts` covers an outage: the API's own 503 passed
on with its `Retry-After`, a 503 for every range a fixture does not hold
(after its last date, without an end date, before a trimmed fixture's first
date), and the fixture with `served_from` and `data_through` for a range it
holds.
`tests/api/offline-pagination.test.ts` and `tests/lib/offline-query.test.ts`
cover the offline answers of the three paginated routes: the API's envelope,
`limit` capped at 200, `offset`, the date, store, department, severity and
rule filters, and the 422 and 400 responses.
`tests/api/offline-row-window.test.ts` covers the two routes whose fixture is
trimmed to the last 28 days: the window ends on the snapshot manifest's last
date and has every day in it, `total` counts the trimmed rows, a range
that starts before the window, or has no start, is a 503 offline as on the
fallback (`offline-coverage.test.ts`), and `X-Fixture-Window` is set offline and
on the online fallback and absent on a live answer.
`tests/lib/fixture-size.test.ts` fails when a file under `fixtures/` is over
1 MB.

**Online loaders:** `dashboard-data-online.test.ts`,
`stores-data-online.test.ts`, `departments-data-online.test.ts`,
`exceptions-data-online.test.ts` and `detection-quality-data.test.ts` run
each loader against hand-written summary responses
(`tests/support/summary-samples.ts`, a window that reaches into 2026): the
exact requests, the mapping to the view model, 404 and 422 as not found, and
the fallback to the snapshots, which must equal the offline result apart from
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

**Against a running API:** `tests/contract/live-api-schema.test.ts` requests
every summary in the snapshot manifest and checks each answer has exactly
the fields of its schema in the committed OpenAPI document, a known
`served_from`, and passes the runtime checks. It runs only with
`LIVE_API_BASE_URL` set (fixture mode is enough) and is skipped otherwise.
The figures themselves are compared by the platform, which exports fresh
snapshots from its stack and checks them against the manifest.

**Pages:** `about-detection-quality.test.tsx` checks the verdict is only
shown with its scope and that no overall accuracy figure appears;
`drilldown-errors.test.tsx` checks a drilldown answers 404 only for an id
that is not in the data, and `drilldown-id-parsing.test.tsx` that an id which
is not plain digits (`1abc`, `1e3`, `-1`) answers 404 without a lookup; `drilldown-status.test.ts` checks no
`loading.tsx` sits on or above a drilldown, which would turn the 404 into a
200; `data-pages-freshness.test.tsx` checks every data page shows its source
and data-through date, offline and after a fallback, and online carries the
API's `served_from` in `data-served-from` without showing it; `about-anchor-links.test.ts` checks every link to
a decision, lesson or operations item points at an anchor that exists.
`copy-facts.test.ts` checks the copy (pages, about texts, READMEs) against
facts kept once in `lib/about/platform-facts.ts`: no store count, the
schedule times, the migration count, no sentence that calls the ETL's and
the API's files the same, and no detection figure written into the copy.
The about pages render detection figures from `lib/about/detection-figures.ts`,
which reads the one report the portal holds and names its chain and window
(`tests/lib/detection-figures.test.ts`).
`drilldown-prerender.test.ts` checks the drilldowns are built for every store
and department in the snapshots, and `tests/lib/warm-pages.test.ts` reads the warm list from the
source the way the platform does.

`pnpm test:coverage` measures `lib/` and `app/api/` and fails below 90% of
lines, statements or functions or 89.6% of branches (`vitest.config.ts`).
Branch coverage sits closest to its floor, so a change that adds untested
branches there is the one likely to trip it.

## Conventions

- Import route handlers statically at the top of the file. They read
  `API_MODE` and `API_BASE_URL` per request, so no per-test re-import is
  needed, and the fixture parse happens at collection time, outside any
  test timeout. Mutate the environment with `vi.stubEnv` and `fetch` with
  `vi.stubGlobal`, and undo both in `afterEach`.
- Mapper and loader tests build their own small inputs inline
  (`tests/support/summary-samples.ts`); the snapshot, contract and
  fixture-loader tests read the committed files.
- A test that pins a canonical number says in a comment what the number
  is, so a regeneration diff is readable.

## Known weak areas

- Charts and most presentational components have no rendering tests;
  assertions on Recharts SVG are brittle, so the data they draw is
  asserted at the mapper instead.
- `logger.test.ts` keeps one structural test (the logger's methods
  exist). Observability is not a data hot path; the metrics are tested
  through the `/api/metrics` route (`tests/api/metrics-route.test.ts`).
- Next's caching itself (static pages, tag revalidation, the 5 minute
  fallback lifetime) is not covered by the suite; it was checked by hand
  against a production build and a stub API, as the README describes.
- No browser end-to-end tests and no visual regression tests.

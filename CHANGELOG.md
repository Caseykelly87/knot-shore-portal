# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- The detection-quality page shows each rule's floor with its checks on
  the training seed, the holdout seed and the year after the last fit
  (`#floors`), and a section on that year (`#time-holdout`) with the
  labor band result stated as a finding: what the year showed, why (the
  sim's yearly labor cost increase) and that the rule is left unrefit on
  purpose until real data from the new year exists. The verdict banner
  reads the API's floor checks: it covers every rule on both seeds and
  names a break on the later year without failing. The ETL, operations,
  API and decisions pages describe the per-rule floors in place of the
  global floor (recall 0.35, false-positive rate 0.10).

- An accessibility check in the test suite, so CI runs it on every pull
  request (`tests/a11y/`). axe-core (pinned, already in the lockfile
  through the lint rules) runs over every public page and the triage
  pages and fails on any violation; a contrast test computes every text,
  focus ring and form field colour pair from the theme and refuses the
  text colours that measured under 4.5:1.

### Fixed

- A duplicated department row raises one flag, not two: the fixtures,
  snapshots and OpenAPI copy come from the API built with the ETL's fix.
  The frozen window has 1,199 flags, not 1,289 (warnings 701, not 791),
  stores 1 to 22 show fewer flags, and recall and every sales figure are
  unchanged.

- Charts have a text version and a keyboard path. Each chart is one image
  whose label points to a "Show the numbers" table under it, closed until
  opened and rendered on the server, with the same figures. In the tables
  under the top-stores and sales-by-store charts, each store links to the
  page its bar opens, so a keyboard reaches what only a mouse could.
- Chart colours reach 3:1 on the card: the prior-year line is grey and
  dashed (was sea glass, 2.6:1), and the top-stores bars use darker shades
  (the three lightest were 2.6:1, 2.0:1 and 1.6:1).
- The triage demo never sits on "Starting the demo". When the sign-in
  provider's bot protection shows a check, the page says so at once and
  asks the visitor to complete it; when the sign-up has not finished after
  8 seconds with no check showing, it says so and what to do; after 60
  seconds it says the sign-up did not finish and the button reloads the
  page. A visitor still working on a check is not stopped.
- Triage pages no longer show user ids. In History, notes, the
  acknowledgement line and the "someone else changed this flag" message,
  the signed-in user reads as "you", another member as "member" and a
  four-character tag made from a hash of their id, and a write by a
  database role as "database maintenance". No name is looked up at the
  sign-in provider, so a page costs no extra call.
- History shows a flag's first acknowledgement as "Acknowledged". The
  database records a flag's first change as the creation of its triage
  record, and History labelled that "Triage record created" even when the
  change was an acknowledgement; it now reads the created entry's values
  and shows an acknowledgement, or a status change from Open, for what it
  was. "Triage record created" stays for a record whose first change was a
  note.
- Keyboard and contrast, from an accessibility check of every public page
  and the triage pages:
  - A "Skip to main content" link is the first stop for the Tab key.
  - The site header's links show a light focus outline on the dark header,
    and the current page's link is marked with `aria-current`.
  - Every navigation landmark has a name (Main, Breadcrumb, the contents
    lists on the lessons, decisions and operations pages), and department
    cards are level 2 headings under the page's level 1.
  - The exceptions filters name their groups and controls, and a severity
    level that is not chosen keeps full-contrast text in place of a 50%
    fade; the chosen level is still marked by colour and `aria-pressed`.
  - Text colours below 4.5:1 now pass: KPI deltas that are down (was
    4.3:1), neutral (was 2.6:1) or missing (was 3.2:1), and the
    verdict and "What these numbers are" labels on the detection-quality
    page (was 4.2:1 and 4.47:1). Focus rings that used sea glass (2.6:1)
    use kelp green, and form field borders are dark enough for 3:1.
  - The footer's mode badge says its full meaning in text a screen reader
    reads, in place of an `aria-label` on a plain span.
- Triage, found in production after sign-in went live (Dec 2026):
  - The demo button opens `/triage` with a full page load. The client-side
    route change it used raced Clerk's own refresh after the sign-up and
    could leave the page on "Starting the demo" although the demo had started.
  - On triage pages the site header shows "Signed in as" and the username, or
    "Sign in" while signed out, from the triage layout. Public pages keep the
    plain link and still read no cookie and load no sign-in script.
  - A flag's page formats "What was flagged" by the rule's unit, with the
    same formatters as the sentence above it; a band whose ends are equal
    shows one value.
  - Triage times (the sandbox's end, notes, history, acknowledgements) are in
    Central time, as on the rest of the portal, in place of UTC.
  - A demo that cannot start leaves no account: the server removes the
    account when it can, and otherwise the browser removes the account its
    click made. `startDemoAction` no longer redirects when it finds no
    session, so the browser hears why. A removal that fails is logged.
  - Failures are logged: every failed triage server action writes one line
    (`triage_action_failed`: action, step, reason code; no token, user id or
    secret), the demo button logs its errors to the console, and the proxy
    logs a sign-in check that fails for a configuration reason, such as
    `unexpected-error` from a wrong `CLERK_SECRET_KEY`, as
    `triage_auth_configuration_problem`.
- `/pipeline` marks a missing value with "n/a", as the rest of the portal
  does, in place of an en dash: a run's macro status and row counts, a
  mart's date and run, and a dbt build's load.
- `/pipeline` shows "Rebuilt on every build" as the build time of a mart
  that records none, such as `dim_store`, in place of "Not recorded".
- The offline `/api/*` routes take their rule ids from `lib/rule-catalog.ts`
  and no longer keep a second list in `lib/offline-query.ts`.
- A 500 that Cloud Run sends itself, when a request waited too long for the
  API's cold instance, is tried once more after one second if that fits the
  page budget. It is told apart by the missing `X-Request-ID` header, which
  the API sets on every answer it sends. Before, a build that met it built
  those pages from the fixtures, as in the builds of Dec 16 and Dec 18. A 500
  from the API itself is still not retried.
- `/api/metrics` answers only a request with `Authorization: Bearer $METRICS_TOKEN`
  and gives a plain 404 to any other request, and to every request while
  `METRICS_TOKEN` is unset. Before, it served the portal's request counts,
  latencies and Node.js process figures to anyone.
- The dashboard, `/stores` and `/departments` have their own error pages, like the
  drilldowns and `/exceptions`. A failed render there keeps the site header and
  offers a retry; before, it fell through to the global error page, which
  replaces the whole page.
- A page render that wakes the API after an idle spell waits for it. Each
  request may take 15 seconds (was 5) and a page 20 seconds in total (was 7),
  and the data pages set `maxDuration` to 30 seconds. The shorter wait gave up
  while Cloud Run and the Neon database were still starting, built the page
  from the fixtures, and each retry five minutes later met an API that had gone
  idle again.
- Offline and on fallback, `/exceptions` answers from every flag of the
  frozen window (`fixtures/anomalies.json`), so a date filter before June 2024
  counts its flags instead of showing none. A range outside the copy is shown
  as unavailable, and one that runs past it says which part the counts cover.
- During an outage the `/api/*` proxies answer from their fixture only a
  range it holds every row of, with `served_from` and `data_through` in the
  body; any other request is a 503 with `reason`, `data_through` and
  `Retry-After`. An upstream 503 stays a 503.
- A labor average or margin the API reports as null shows as "n/a", not 0,
  and has no change against it.
- The detection-quality page shows the freshness line; the fixture banners
  name the knot-shore chain and the frozen window; the stale mark shows when
  the API says its files stand in for a database that is not serving.
- The about pages read detection figures from the bundled report and name its
  chain and window, no longer call the ETL's and the API's files the same,
  say a dropped department moves store sales and labor share, describe
  `/exceptions` as rendered per request, and name both chains. The API
  request diagram draws its client box again.
- Recent Exceptions on a store lists the newest flags first.
- A 503 from the API with no `Retry-After`, or an empty one, is no longer
  retried at once: `Number()` read the missing header as 0 seconds. Only a 503
  that asks for a wait in seconds is retried.

### Changed

- Triage sign-in is by username and password only. GitHub sign-in is gone
  from the sign-in page's description, the README and `/about`.

- The portal's public address is https://knotshore.caseykelly.dev. The
  README, the about page, the architecture page and the example in
  `scripts/check-deployed-pages.ts` link to it. The Vercel address still
  serves the same deployment.
- The README, the about pages and each page's fixture note describe the
  fallback as Next 16 handles it: a page built from fixtures is rendered from
  the API again on the first visit after 5 minutes, the home page included.
  They said "within the hour", and the README named the Next 14.2 exception
  for `/`. `tests/app/copy-facts.test.ts` fails on the old wording and checks
  that each of those places names the 5-minute retry.
- Next.js 16.5.1 with React 19.3 (was Next.js 14.2.35 with React 18). Page
  params and search params are awaited, and the revalidate route expires the
  data tag at once with `{ expire: 0 }`, as before. The upgrade clears 17 of
  the 20 advisories `audit-allowlist.json` held; the 3 left are build-time
  only.
- `pnpm lint` runs ESLint 10 with a flat config over the whole repo, tests
  and scripts included (`next lint` covered app, components and lib only).
- The `/exceptions` loading state follows the page's layout and says, online,
  that the API can take up to 20 seconds to start after a quiet spell.
- The Try again button on every error page calls Next.js's `retry`, which asks
  the server for the page again (was `reset`, which re-rendered the result that
  failed, so a page that failed while the API was starting stayed failed).
- CI fails on a high or critical production advisory not listed with a reason
  in `audit-allowlist.json` (README, Dependency advisories); the workflow has a
  read-only token and actions pinned to commits. The image optimizer is off.
- Types regenerated from the API's OpenAPI document with the source fields
  and the 503 body.
- Types regenerated from the API's current OpenAPI document: `/health` may
  answer with `reason` "busy" and `served_from` null, with `Retry-After`.

- `/exceptions` is filtered and paged by the API. The filters (severity,
  rule, store, dates) and the page number are in the URL; the server asks
  `/summary/exceptions` for one page of 50 flags with them and caches each
  view's answer under the data tag. Every flag in the window can be reached;
  before, the page held the newest 1,000 and filtered those in the browser.
  The summary strip shows the API's severity counts for the window, the
  matching count and the rules as links; the counts by rule and by month are
  gone, because the API's answer does not carry them. Severity is one level at
  a time, and the table keeps the API's newest-first order. Offline and on
  fallback the same view is answered from the snapshot, and a notice says it
  holds the newest 1,000 of the window's 1,289 flags.
- The OpenAPI copy and generated types follow the API's exceptions filters
  (`severity`, `rule_id`, `store_id`).
- The operations page, the architecture page and the scheduling decision
  state the platform's alerts: a failed daily run opens or updates a GitHub
  issue, a failed scheduler dispatch raises a Cloud Monitoring email alert, and
  the runbook keeps dated reminders for the token expiry and GitHub's 60-day
  schedule disable. The backup schedule is named (11:23 UTC).
- The about pages and README state the migrations (five), the dispatch time
  (10:07 UTC, GitHub's schedule as a backup), the chains the ETL's and the
  API's parquet copies hold, the three Python repos, the platform's runbook and
  the per-store trading dates as the repos have them. The cross-repo facts are
  kept once in `lib/about/platform-facts.ts`.
- `package.json` pins pnpm 9.15.9 in `packageManager`.

- Offline mode shows the live knot-shore chain: the summary snapshots are the
  API's export of its frozen window (manifest SHA-256 `7cb54a07...2b8f`, 24
  stores open by 2025-12-31), and the store and department ids, the build's
  warm list and the row fixtures are regenerated from them. The OpenAPI copy
  and generated types follow the API's chain-aware release (`street`,
  `subdivision`, `region`, `close_date`, `is_open`, `store_days`, `chain_id`).
- The offline row fixtures hold the last 28 days of the frozen window
  (2025-12-04 to 2025-12-31: 672 store-day rows and 6,718 department rows),
  because 90 days of the chain's department rows are 2.9 MB. The capture
  scripts ask the API for the department rows of that window only, since the
  API refuses an offset past 100,000.
- The daily job's warm list takes its drilldown ids from the API's
  `/summary/stores` and `/summary/departments` at run time (README), so a store
  that opened after the build is warmed and checked. `PAGES_TO_WARM` remains
  the build's prerender list.
- The dashboard, about pages, README and testing notes no longer state a store
  count; the about index and simulator page describe the chain as data, with
  the counts and openings read from the snapshot. The container smoke test
  reads the expected store count from the fixture.

- The about pages describe the current architecture. Operations, API,
  Architecture, ETL, the about index and the decisions entries on scheduling,
  caching and the two modes no longer say the grocery data is SQLite or parquet
  read by pandas on every request, or that nothing runs on a schedule. They now
  describe Postgres on Neon, the Alembic migrations, the dbt marts the API
  answers each summary from (landing-table SQL as the fallback, bundled files
  only when the database is unreachable), the daily job triggered at 10:07 UTC
  by Cloud Scheduler with GitHub's schedule as backup, and the limits: free
  tiers, cold starts, no alert on a failed run. The API page's `/health`
  example has `served_from`, `marts`, `recent_runs`, `on_target`,
  `target_data_through` and `macro_pipeline.last_refresh`.

- The OpenAPI copy and generated types follow the API's `/health`, which adds
  `recent_runs`, `on_target` and `target_data_through` to the grocery pipeline.
  Online, `/api/health` relays them as sent. The offline `fixtures/health.json`
  has an empty `recent_runs`, a `null` `on_target`, and `target_data_through`
  2025-12-31, the end of the frozen window.

- Offline `/api/store-metrics` and `/api/department-metrics`, and their online
  fallback, answer from fixtures trimmed to the last 90 days of the frozen
  window (2025-10-03 to 2025-12-31): 720 store-day rows and 7,193 department
  rows, down from 5,848 and 58,421 (the department fixture was 11.7 MB, now
  0.97 MB). `total` counts the rows the fixture holds, paging and filters are
  unchanged, and the window is stated in an `X-Fixture-Window` response header
  (`2025-10-03/2025-12-31`, read from the rows). `scripts/regenerate_offline_fixtures.py`
  and `scripts/capture-fixtures.ts` write the trimmed files, and the Python
  script fails when a fixture it wrote is over 1 MB. `anomalies.json` is still
  whole.

- Offline mode, and a page that falls back because the API failed, show the
  API's own figures: each page maps the API's `/summary/*` response for the
  frozen 2024 to 2025 window, captured in `fixtures/api-snapshots` by the API's
  `scripts/export_summary_snapshots.py`, through the same function as a live
  answer. The portal computes no aggregate of its own; only the change between
  two periods is worked out here. Fixture pages are dated by the snapshots'
  data window (2025-12-31).
- The summary payload types are generated from the API's OpenAPI document
  (`openapi/economic-data-api.json`, `lib/generated/api-types.ts`, `pnpm
  api-types`) instead of written by hand; `lib/api-types.ts` makes
  `served_from` optional so the portal works with an API that does not send
  it. The Health type is generated too.
- The store and department drilldowns are prerendered for the ids in the
  snapshots, and `PAGES_TO_WARM` is written from the same ids by
  `scripts/generate-chain-pages.ts` (`pnpm chain-pages`). It is still a literal
  array, and still the same 23 paths.
- The coverage gate for branches is 89.6%, at least half a point under the
  90.19% measured after the shapers were removed; lines, statements and
  functions stay at 90%.
- The opt-in live API test checks every summary request against the committed
  OpenAPI schema (`LIVE_API_BASE_URL`) instead of comparing online and offline
  view models.
- `/stores/[id]` and `/departments/[id]` accept only an id made of digits.
  `/stores/1abc` used to render store 1 because the id went through `parseInt`;
  it now answers 404.
- Department gross margin is weighted by net sales, `sum(net_sales * margin) /
  sum(net_sales)` after the exact duplicate rows are dropped, as in the
  warehouse. It was the unweighted mean of the daily rates. The department card
  reads "Gross Margin" instead of "Avg Gross Margin".
- Offline `/api/store-metrics`, `/api/department-metrics` and `/api/anomalies`
  apply `limit` (1 to 200, default 50), `offset`, `start_date`, `end_date`,
  `store_id`, `department_id`, `severity_level` and `rule_id`, and return the
  API's `{ total, limit, offset, items }` envelope with its 422 and 400 answers.
  They used to return the whole fixture whatever the query said. Their online
  fallback gives the same offline answer to the query, and `store_id` and
  `department_id` accept any positive id (an unknown one is an empty page),
  as the API does.
- The Dockerfile takes the API mode as a build argument, `API_MODE`, default
  `offline`, and the runtime stage keeps it. An image built without it used to
  serve prerendered demo pages even when started with `-e API_MODE=online`.
  The README commands show both builds.
- The about pages describe the PostgreSQL 16 integration tests in the ETL and
  API repos and what they do not cover, the ETL's dbt warehouse, mypy in CI and
  the grain of the macro series (monthly, quarterly or annual). They link the
  platform repo's decision records.
- Online, page loaders call the API's `/summary/*` endpoints at `API_BASE_URL`
  directly, at most two requests per page, instead of paging every row through
  the portal's own `/api/*` routes with `no-store`. Each validated result is
  cached with `unstable_cache` under the tag `knot-shore-data`; a malformed or
  wrong-shape body, or an answer the API served from its own fixtures, is not
  cached. The prerendered data pages are served from the cache until revalidated
  and rendered again hourly from it without calling the API. Concurrent renders
  share one request per path.
- The stale badge is judged at render time from data-through against today's
  America/Chicago date (more than two days behind), not taken from the API's
  answer.
- A page waits at most 7 seconds for the API in total and each request at most
  `API_PAGE_TIMEOUT_MS` (default 5000). On any API failure the page is built
  from the bundled fixtures, says so, and is cached for 5 minutes.
- Online, the store drilldown reads `/dim-stores` and `/summary/stores/{id}` in
  parallel; an id must be in the dimension and have a summary, and a 404 or 422
  from a store or department summary is a 404 page. The margin shown online is the API's sales-weighted figure.
- The footer shows the configured mode only ("Demo Mode" or "Live Mode"); the
  per-request fallback flag in `lib/data-source-state.ts` is replaced by a page
  freshness model.
- The departments index takes the number of stores from the store dimension;
  the sales trend series is named for the years it spans; the store exception
  card no longer says "both years"; the exceptions header states the flags' own
  date span.
- `/api/health` and `fixtures/health.json` follow the API's new shape:
  `datasets` instead of `files`, with `reason`, `data_through`, `last_run` and
  `stale`.
- `/about/detection-quality` is prerendered and cached with the data pages
  instead of rendered on every request. It states that the evaluation covers
  the fixed reference window and is not refreshed daily, and, when the data
  runs past it, that the other pages run through the data-through date.
- A 503 with `Retry-After` from the API (a busy database) is retried once when
  the wait fits the page budget; otherwise the page falls back as for any
  other failure.
- The ETL about page labels the band table as the bands fitted on the 2024 to
  2025 window and describes the revision effective 2026-01-01 for the margin,
  ticket and labor bands. The ETL, operations and API about pages describe dbt
  on Postgres, the grocery database load and the API's database tests.
- README and about pages describe cached online mode, revalidation, the
  freshness line and the live pipeline as it runs: the portal on Vercel in
  online mode, the API on Cloud Run, Neon Postgres and the daily job in the
  platform repo. The decision on the public site's mode is now "Online mode
  for the public deployment, with fixtures as fallback", and a test keeps the
  about sources and the README free of the phrases that called the site
  fixtures-only or the pipeline undeployed.
- The README says `/api/metrics` is public on the demo deployment on purpose,
  as the API's `/metrics` is, and what a real deployment should do instead.
- `/stores/[id]` and `/departments/[id]` are prerendered for the eight stores
  and ten departments, cached under the data tag until the revalidate route
  clears it, and rendered again at least hourly, like the index pages. In
  online mode they were rendered per request, so a visit while the API was
  starting from zero ran past the page's time budget and fell back to the
  fixtures. Other ids are still rendered on request and answer 404.
- `PAGES_TO_WARM` lists the 18 drilldowns after the five existing pages, as
  literal paths, so the daily job warms 23 pages.
- A gross margin flag is described as the store-day's most extreme department
  margin instead of a bare "Actual" value.
- CI starts on every pull request. A `changes` job lists the changed files
  with `git diff`, the Linux and Windows jobs run unless all of them are
  documents the workflow lists, and a `gate` job always runs and fails when a
  job it waits on failed or was cancelled. `gate` is the one check to require
  on `main`. Before, a pull request that changed only those documents started
  no workflow, so a required check never reported.

### Added

- Signed-in exception triage at `/triage`, off unless `TRIAGE_ENABLED` is
  `true`. A signed-in user lists the workspace's flags with the public
  filters plus a status filter, paging, a status badge written out in words,
  whether each flag is acknowledged and its note count; opens a flag to see
  its values, acknowledge it, change its status, add notes of up to 1,000
  characters and read its notes and audit trail; and lists the triage
  records whose flag is no longer raised (`/triage/orphans`). A status change
  sends the version the page read, and when someone changed the flag since,
  the page says so and shows its status now, who set it and when. Sign-in is
  Clerk (`@clerk/nextjs` 7.15.3, pinned), GitHub for the owner, and
  `/triage/sign-in` has a "Try the triage demo" button that first asks the
  API's `GET /triage/demo/capacity` (no token) whether a sandbox is free and
  stops with a plain message when none is or the check fails, then signs the
  visitor up with a generated username and password through Clerk's own
  sign-up flow, so its bot protection runs, then starts a 24 hour sandbox
  with the API's `POST /triage/demo`. When the demo still cannot start, the
  account made in that click is deleted (only a generated demo account: no
  GitHub link, email or phone) and the browser signs out, so a refused
  visitor keeps no account. Every server action answers 404 while triage is
  off, before it reaches Clerk or the API. The portal's server calls the API's new
  `/triage` routes with the session token and no caching; the browser never
  calls them. The OpenAPI copy and `lib/generated/api-types.ts` are updated
  from the API.
- The public pages are unchanged: `proxy.ts` runs on `/triage` only,
  `ClerkProvider` wraps the triage layout only, and every `/triage` answer is
  `private, no-store`. With triage off `/triage` answers 404 without touching
  Clerk, so builds and CI need no Clerk keys. On a production deployment a
  `/triage` request on another address than `TRIAGE_ORIGIN` (default
  https://knotshore.caseykelly.dev) gets a 308 there. The header shows a
  plain "Sign in" link to `/triage` when triage is on.
- `pnpm check-static-routes`, run in CI after `pnpm build`: fails when a
  public page stops being prerendered (apart from `/exceptions`, which renders
  per request by design) or its client bundle includes Clerk.
- `/pipeline` shows dbt's test results: a fifth check on whether the latest
  recorded dbt build passed its tests, a table of the newest 10 builds with
  their test and model counts, and the tests of the latest build that warned,
  failed or errored, from the API's new `dbt_builds` and `dbt_problems` on
  `/health/pipeline` (the OpenAPI copy and `lib/generated/api-types.ts` are
  updated from the API). When the API reports none, or is older than those
  fields, the check is a note and the section keeps pointing to the daily
  job's summary.
- The Vercel build wakes the API before `next build` (`pnpm wake-api`): it asks
  `/health` every 2 seconds for at most 60 seconds, says why when it gives up,
  and never fails the build.
- A production build on Vercel stops when any prerendered data page was built
  from fixtures, or recorded nothing (`pnpm check-build-pages`), so the
  deployment already live stays live. Each page's freshness line records what
  the page was built from while `next build` renders it
  (`.next/page-sources.jsonl`), and the check reads that record. `PUBLISH_FIXTURE_PAGES=true` lets it publish them during an API outage,
  and the build log says so. Before, the production build of Dec 18, 2026
  published the home page and the detection quality page from fixtures.
- `.github/workflows/deploy-check.yml` reads every prerendered data page from
  the production address after each production deployment, without
  revalidating, and opens an issue when any page was built from fixtures. It
  runs once the repository variable `PORTAL_URL` is set.
- `tests/app/copy-facts.test.ts`: one check per fact that has gone stale in
  the copy (store counts, the schedule, the migrations, the two parquet copies,
  offline-only wording, tool names), read from data or from
  `lib/about/platform-facts.ts`.
- Tests of the dashboard deltas and the store list at the edges of the data
  (no comparison period, no labor values, no window, missing place fields).

- The store list is a table: store, street, area, city, region, profile,
  opening date, sales, transactions and exceptions, sortable by every column
  but street and area and filtered by region, city and profile. Filters and
  sort are kept in the URL (`/stores?region=...&profile=...&sort=...&dir=...`),
  as on the exceptions page. Column headers are buttons with `aria-sort` and
  the filters are native selects. The server-rendered HTML holds the table
  with the default sort.
- The store page header shows the street (never a house number), the
  subdivision or neighbourhood, the city and the region from the API.
- A store that opens after the build renders on its first request
  (`dynamicParams = true`, stated on both drilldowns). When the API fails and
  the snapshots have no copy of a store, its page says the store has no
  offline copy instead of answering 404.
- `lib/profiles.ts`, the one source of profile labels and colours, with a
  label and neutral colours for a profile the data adds later.
- `tests/app/store-count-copy.test.ts` fails when a page, about text or README
  writes a store count ("eight stores", "an 8-store chain").

- Tests for `lib/use-exceptions-filters.ts` (reading and writing the URL) and
  `app/api/metrics/route.ts` (per-request output, shared registry). The
  deployment-state test also rejects the stale SQLite, parquet, pandas and
  no-scheduler statements.

- `tests/lib/fixture-size.test.ts`: no file under `fixtures/` may be over 1 MB.

- Each data page's freshness line carries the API's `served_from` (`mart`,
  `landing` or `fixture`) in a `data-served-from` attribute for acceptance
  checks. It is not shown, and it is left out when the API does not send it.
- The offline `/api/health` reports `served_from: "fixture"`, `marts: null` and
  `macro_pipeline.last_refresh: null`, as the API's schema has them; online it
  relays the API's values.
- `pnpm api-types:check` and `pnpm chain-pages:check` fail when a generated
  file is out of date, and a test checks the snapshots against their manifest.
- A decision record: "Offline mode replays captured API responses".
- A short introduction on the home page and `/about`: Knot Shore is a fictional
  grocery chain, the project is a portfolio piece, and a simulator generates the
  data. `/about` and the decisions page also say that sign-in is out of scope on
  purpose. The README opening says the same.
- A note at the top of `/exceptions` saying that the simulator plants known
  faults on purpose for the detection rules to catch, linking to the
  detection-quality figures, and giving the flags per 100 store-days.
- `pnpm test:coverage`: `@vitest/coverage-v8` 2.1.9 over `lib/` and
  `app/api/`, failing below 90% lines, statements, branches or functions.
- `.env` and `.env.*` are git-ignored; `.env.example` stays tracked.
- Tests for route id parsing, the sales-weighted margin and the offline
  pagination and filters.
- `POST /api/revalidate`, protected by `REVALIDATE_SECRET` (bearer token,
  compared in constant time, never logged). Disabled with a 503 when the
  secret is unset. It checks the API's `/freshness` first and keeps the cached
  pages when the API is down (502), serving fixtures (409) or mid-run (409);
  otherwise it calls `revalidateTag()` and answers 200 with the data-through
  date. The pages the job must then request and check are exported as
  `PAGES_TO_WARM` (`lib/warm-pages.ts`).
- Each data page shows its source (live database, API fixtures or portal
  fixtures), its data-through date, a stale badge and any fallback.
- `API_PAGE_TIMEOUT_MS` and `REVALIDATE_SECRET` in `.env.example`.
- Tests for the online loaders, the request budget per page, the revalidate
  route, the freshness line on every page, the offline figures against the
  API contract's frozen-window values, and an opt-in parity run against a live
  API.

- `/pipeline`, linked from the top bar: the daily pipeline's recent runs, how
  current its data is against the date it should reach, each dbt mart's last
  build and the row count of every table the API reads, from the API's new
  `/health/pipeline` (the OpenAPI copy and `lib/generated/api-types.ts` are
  updated from the API). The answer is at most five minutes old. The page
  never shows fixture data: without the API it says the state is unknown, and
  in demo mode that there is no run log. dbt's test results are not stored
  where the API can read them, so the page points to the daily job's summary
  for them.

### Removed

- The per-file copy scans (`store-count-copy.test.ts`,
  `about-deployment-state.test.ts`, 106 tests), replaced by the fact checks
  above; the export-type checks in the logger and metrics tests; the
  one-sentence ETL page test.

- The offline shapers and the arithmetic they needed: `shapeDashboardData`,
  `shapeStoresIndexData`, `shapeStoreData`, `shapeDepartmentsIndexData`,
  `shapeDepartmentData`, the offline flag window, the comparison period rule,
  `lib/department-rows.ts`, `lib/store-metrics-loader.ts` and the hand-written
  `lib/summary-types.ts`, with their tests and the parity tests
  (`summary-contract.test.ts`, `live-api-parity.test.ts`) that compared them
  with the API. No page reads the row fixtures now; they stay for the `/api/*`
  proxy routes.
- `lib/get-base-url.ts`, `lib/pagination.ts` and `lib/dim-stores-fetch.ts`,
  which existed for loaders that called the portal's own routes.

### Fixed

- The flags-per-100-store-days figure on the exceptions page divides by the
  API's `store_days`, not days times stores, which counted days before a store
  opened.

- An empty `from`, `to` or `rule` parameter on `/exceptions` no longer counts as
  an active filter.

- An exceptions row whose store the API cannot name (`store_name: null`) shows
  "Store <id>" instead of an empty store column.
- When the API returns only the newest exceptions (`truncated: true`), a
  notice above the table gives both numbers and says the counts and filters
  cover the returned flags only. `truncated` is optional; an answer without
  it is read as complete.
- `getUpstreamBaseUrl()` strips trailing slashes, so an `API_BASE_URL` ending
  in `/` no longer sends the `/api/*` proxy routes to `//path` and a 404.
- Tests that run a loader's offline or fallback path import the large fixture
  files at collection time, so `pnpm test` no longer times out on a slower
  machine while the department rows are first loaded.

## [1.1.0] - 2026-11-29

### Changed

- An unknown store or department id now answers with a real 404 status and the
  not-found page. The two drilldowns have no `loading.tsx`, and the dashboard
  and its skeleton moved into the `app/(dashboard)` route group so no loading
  boundary sits above a drilldown. A test fails if one is added.
- The offline detection-quality fixture is regenerated from the API's holdout
  report; no other fixture changed.
- The ETL, decisions and operations pages describe the holdout evaluation.
- The about pages describe the current design instead of what an earlier
  version did, and no longer quote a test count.
- Em and en dashes are gone from the about pages and the app comments.
- `scripts/regenerate_offline_fixtures.py` advances its page offset by the rows
  received and stops on a short page. `fetchPaginated` advances its offset the
  same way but stops on an empty page. A rerun against the API on `main`
  reproduces every committed fixture byte for byte.
- The README, the flag module header and the operations page state that the
  live-mode footer reads "Live Data" even while the portal is on fixtures,
  because it renders before the page's fetches return.

### Added

- Holdout results on `/about/detection-quality`: the thresholds fitted on the
  training seed (42) scored unchanged on a holdout seed (43), beside the
  training results, with a plain statement of what that shows and what it does
  not. The verdict still comes from the training seed only. A report without a
  holdout renders the training results and one line saying none was reported.
- The detection-quality types accept `holdout`, `scope.window` and
  `scope.training_seed` as optional.
- `CONTRIBUTING.md`, this changelog and a pull request template.
- A test that no `loading.tsx` sits on or above a drilldown route.

### CI

- The workflow runs only when a change touches code, configuration, fixtures,
  tests or the workflow itself, so documentation-only changes do not run the
  suite.

## [1.0.0] - 2026-11-29

State of the portal as merged to `main`.

- Next.js 14 App Router application: dashboard, store index and drilldown,
  department index and drilldown, exceptions triage table, and an `/about`
  documentation hub with a detection-quality page.
- Two data modes. Offline (the default) serves JSON fixtures captured from the
  API; online proxies a running API, falls back to the fixtures only when the
  upstream cannot be reached, and passes error statuses through.
- Shapers in `lib/` aggregate rows for every page. A contract test runs the
  captured fixtures through each shaper and compares the results with the
  API's own aggregates.
- Fixtures regenerated from the two-year canonical dataset with
  `scripts/regenerate_offline_fixtures.py`.
- The detection-quality page shows the regression-floor verdict only next to
  the rules it covers.
- Structured JSON logging, a request id on every `/api/*` request, and
  Prometheus counters at `/api/metrics`.
- Self-hosted fonts and a bundled Mermaid, so `next build` needs no network
  access.
- Online-mode builds render the data pages per request.
- Docker image on `node:22-alpine` with pnpm 9.
- CI on pull requests and pushes to `main` and `dev`: install, audit, lint,
  type check, tests and build.

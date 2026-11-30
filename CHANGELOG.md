# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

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

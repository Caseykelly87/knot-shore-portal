# Fixture regeneration

The portal ships captured API output so offline mode serves real API
responses without a running server. It needs refreshing only when the
upstream API's response shape or canonical demo data changes. There are
two sets:

- `fixtures/api-snapshots/`: the `/summary/*` responses the pages show
  offline and after a fallback, with a manifest of SHA-256s.
- `fixtures/*.json`: the row and reference responses the `/api/*` proxy
  routes serve offline and as their fallback. No page reads them. None is
  over 1 MB; store-metrics and department-metrics hold the last 28 days.

## Summary snapshots

The API's own script writes them, from an API checkout with its
`requirements.txt` and `requirements-dev.txt` installed:

    python scripts/export_summary_snapshots.py --out <portal>/fixtures/api-snapshots

It owns `summary/` and `manifest.json` in that folder and replaces both.
Then, in the portal, write the store and department ids and the warm list
from the new snapshots:

    pnpm chain-pages

`tests/lib/api-snapshots.test.ts` fails when a file does not match the
manifest, and `pnpm chain-pages:check` when the ids or the warm list were
not regenerated. In the API repo,
`python scripts/export_summary_snapshots.py --out <portal>/fixtures/api-snapshots --check`
exits 1 when the committed snapshots differ from what that API commit
exports.

## API types

`openapi/economic-data-api.json` is a byte copy of the API's committed
`openapi.json`. After copying a new one, run `pnpm api-types` to
regenerate `lib/generated/api-types.ts`; `pnpm api-types:check` fails
when the two disagree.

## Row fixtures

### Source of truth

The canonical data lives in the API repo's bundled parquet files at
`economic-data-api/app/fixtures/*.parquet`. Both regeneration scripts
read from there, directly or through the API, never from a live
database.

### Regenerating

Two scripts produce the same fixtures:

- `regenerate_offline_fixtures.py` imports the API's FastAPI app and
  drives it with `TestClient`, so no server needs to be running. Run it
  with the API's virtualenv Python:

      $env:API_REPO = "C:\path\to\economic-data-api"
      C:\path\to\economic-data-api\venv\Scripts\python.exe scripts\regenerate_offline_fixtures.py

- `capture-fixtures.ts` hits a running API over HTTP:

      pnpm tsx scripts/capture-fixtures.ts

Paginated endpoints (store-metrics, anomalies, department-metrics) are
paged through at the full canonical window, with no `start_date`/`end_date`
filter. `anomalies` is written whole. `store-metrics` and
`department-metrics` are then cut to the last 90 calendar days, counted
back from the newest row, because the portal loads no fixture over 1 MB
(the full department rows are 11.7 MB). The window length is
`ROW_WINDOW_DAYS` in the Python script and `ROW_FIXTURE_WINDOW_DAYS` in
`lib/fixture-window.ts` (a test keeps them equal); the dates come from the
rows. The two trimmed files are written without indentation, since
indented the department rows are 1.4 MB; the Python script exits non-zero
when any fixture it wrote is over 1 MB. Nothing downstream may aggregate
these two fixtures as if they were the whole window: no page reads them,
and the routes say what they hold in `X-Fixture-Window`.
`dashboard-summary` is pinned to calendar 2025 as a fixed KPI canary.

`health.json` is not captured. The API's `/health` describes the API
process (which files it found, whether its database answers), not the
portal, so the portal ships a hand-written file of the same shape: every
grocery data set from a fixture, readable and dated through 2025-12-31
where it has dates, mode `fixture` with reason `not_configured`, and the macro
pipeline `not_configured`, because the portal never reads macro data. It
must never contain a filesystem path; `tests/api/health.test.ts` checks
that.

### Verifying

After regenerating, confirm a paginated fixture spans the expected
window:

    python -c "import json; d=json.load(open('fixtures/department-metrics.json')); i=d['items']; dts=sorted({r['date'] for r in i}); print(len(i),'items',len(dts),'dates',dts[0],'..',dts[-1])"

The canonical store and department windows are 731 unique dates from
2024-01-01 to 2025-12-31 (department-metrics has 160,665 rows, 90 of them
exact duplicates kept as injected anomalies; store-metrics 16,081). The
committed row fixtures hold the last 28 of those dates, 2025-12-04 to
2025-12-31: department-metrics 6,718 rows (5 exact duplicates),
store-metrics 672, with `total` and `limit` equal to the row count. Those
are the figures the command above prints for department-metrics: 6718
items, 28 dates. `anomalies` is sparse and whole: 1,289 rows across 534
dates in the full span. A department-metrics fixture with more than 28
dates, or one over 1 MB, was not trimmed; one with fewer than 28 dates
ending before the canonical's last date is a stale capture.

Rerunning the script against the same API commit reproduces the committed
files byte for byte (`git status` shows no change).

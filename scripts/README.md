# Fixture regeneration

The portal ships captured API output so offline mode serves real API
responses without a running server. It needs refreshing only when the
upstream API's response shape or canonical demo data changes. There are
two sets:

- `fixtures/api-snapshots/`: the `/summary/*` responses the pages show
  offline and after a fallback, with a manifest of SHA-256s.
- `fixtures/*.json`: the row and reference responses the `/api/*` proxy
  routes serve offline and as their fallback. No page reads them.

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
captured at the full canonical window, with no `start_date`/`end_date`
filter. The fixture is a transport format; downstream surfaces aggregate
whatever rows it contains, so a windowed capture silently truncates them.
`dashboard-summary` is the one deliberate exception, pinned to calendar
2025 as a fixed KPI canary.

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
2024-01-01 to 2025-12-31: department-metrics has 58,421 rows (29 of them exact duplicates kept as injected anomalies),
store-metrics 5,848. `anomalies` is sparse: 476 rows across 276 dates in
the same span. A short window (for example 365 dates ending 2025-12-31)
indicates a stale, windowed capture.

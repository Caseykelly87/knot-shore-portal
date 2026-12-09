"""
Regenerate offline-mode JSON fixtures from the upstream API's source tree.

Run when the API's bundled parquet fixtures have changed and the portal's
offline fixtures need to reflect the new responses without going through a
running server.

Usage (from the portal repo root):

    API_REPO=/path/to/economic-data-api \
        /path/to/api/venv/python scripts/regenerate_offline_fixtures.py

On Windows PowerShell:

    $env:API_REPO = "C:\\path\\to\\economic-data-api"
    C:\\path\\to\\api\\venv\\Scripts\\python.exe scripts\\regenerate_offline_fixtures.py

API_REPO is required: the script exits with a message when it is not set.

The script imports the API's FastAPI app via sys.path, wraps it in
FastAPI's TestClient, and writes one JSON file per endpoint into the
portal's fixtures/ directory. The bundled parquets at
economic-data-api/app/fixtures/ are the source of truth.

Endpoints captured (matches the TypeScript capture-fixtures.ts):

  /store-metrics               paginated, last ROW_WINDOW_DAYS days of the canonical window
  /anomalies                   paginated, full canonical
  /dashboard-summary           single,    fixed 2025 window
  /department-metrics          paginated, the store-metrics window only
  /dim-stores                  array,     the open stores
  /insights/detection-quality  single,    scored/unscored rules + floor verdict

store-metrics and anomalies are paged through at the full canonical
window with no date filter, and store-metrics is then trimmed to the last
ROW_WINDOW_DAYS calendar days, counted back from the newest row, because
the full captures are over 1 MB (the portal loads no fixture that large).
department-metrics is asked for the same window alone (start_date and
end_date): the API refuses an offset past 100,000, and the whole
department table is longer than that. The window is read from the rows, not written down, so it
moves when the canonical data does; the portal states it in the
X-Fixture-Window response header. The two trimmed files are written
without indentation (indented, the department rows alone are 1.4 MB).
The script exits non-zero if any file it writes is over 1 MB.
dashboard-summary is pinned to calendar 2025 as a fixed KPI canary. See
scripts/README.md for the regeneration workflow and post-capture
verification steps.

Database settings are removed from the environment; no captured endpoint
reads the macro database. /health is deliberately not captured: it
describes the API process, not the portal. The portal's
fixtures/health.json is maintained by hand; see scripts/README.md.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

API_REPO = os.environ.get("API_REPO")
if not API_REPO:
    sys.exit("Set API_REPO to the economic-data-api checkout (the folder containing app/).")

# The macro database is optional in the API and none of the captured
# endpoints use it, so make sure no database settings leak in from the
# environment.
for var in ("DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"):
    os.environ.pop(var, None)

# Point GROCERY_FIXTURES_DIR at the API's bundled parquets explicitly.
os.environ["GROCERY_FIXTURES_DIR"] = str(Path(API_REPO) / "app" / "fixtures")

# Ensure no live-data paths shadow the bundled fixtures.
for var in (
    "STORE_METRICS_PATH",
    "ANOMALY_FLAGS_PATH",
    "DEPARTMENT_METRICS_PATH",
    "DIM_STORES_PATH",
    "DETECTION_QUALITY_PATH",
):
    os.environ.pop(var, None)

sys.path.insert(0, API_REPO)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

PORTAL_ROOT = Path(__file__).resolve().parent.parent
FIXTURES_DIR = PORTAL_ROOT / "fixtures"
PAGE_SIZE = 200
# Row fixtures covering the whole canonical window are too large to ship
# (department-metrics is about 12 MB). Both trimmed fixtures keep this many
# calendar days, ending on the newest row's date. Keep in step with
# ROW_FIXTURE_WINDOW_DAYS in lib/fixture-window.ts.
ROW_WINDOW_DAYS = 28
# No fixture the portal loads may be larger than this.
MAX_FIXTURE_BYTES = 1_000_000


def capture_paginated(client: TestClient, path: str) -> dict:
    """Loop with offset until the full population is gathered, then return
    a single envelope whose items contain every row."""
    offset = 0
    items: list = []
    total = 0
    while True:
        sep = "&" if "?" in path else "?"
        url = f"{path}{sep}limit={PAGE_SIZE}&offset={offset}"
        res = client.get(url)
        res.raise_for_status()
        body = res.json()
        page = body["items"]
        total = body["total"]
        items.extend(page)
        # Stop when everything has arrived, or when a page comes back
        # short or empty: the server has no more rows to give.
        if len(items) >= total or len(page) < PAGE_SIZE:
            break
        # Advance by the rows received, as fetchPaginated does in the
        # portal, so a page shorter than requested cannot skip rows.
        offset += len(page)
    return {"total": total, "limit": len(items), "offset": 0, "items": items}


def trim_to_last_days(envelope: dict, days: int = ROW_WINDOW_DAYS) -> dict:
    """Keep the rows dated within `days` calendar days ending on the newest
    row's date, in their order, and rebuild the envelope around them.

    The window comes from the data, so it follows a newer canonical. Total
    and limit count the kept rows; the offset stays 0.
    """
    if days < 1:
        raise ValueError("days must be a positive whole number")
    items = envelope["items"]
    if not items:
        return {"total": 0, "limit": 0, "offset": 0, "items": []}
    newest = date.fromisoformat(max(row["date"] for row in items))
    first = (newest - timedelta(days=days - 1)).isoformat()
    kept = [row for row in items if row["date"] >= first]
    return {"total": len(kept), "limit": len(kept), "offset": 0, "items": kept}


def capture_single(client: TestClient, path: str):
    res = client.get(path)
    res.raise_for_status()
    return res.json()


def write_json(filename: str, body, compact: bool = False) -> int:
    """Write one fixture. `compact` drops the indentation: the trimmed
    department rows indented are well over the limit, and the same rows
    compact are under it. Only the trimmed row fixtures are written that way."""
    out_path = FIXTURES_DIR / filename
    if compact:
        text = json.dumps(body, separators=(",", ":")) + "\n"
    else:
        text = json.dumps(body, indent=2) + "\n"
    out_path.write_text(text, encoding="utf-8")
    return out_path.stat().st_size


def main() -> None:
    client = TestClient(app)

    print(f"Capturing into {FIXTURES_DIR}")
    print(f"API source tree: {API_REPO}")
    print(f"API fixtures dir: {os.environ['GROCERY_FIXTURES_DIR']}")
    print()

    store_metrics = trim_to_last_days(capture_paginated(client, "/store-metrics"))
    size = write_json("store-metrics.json", store_metrics, compact=True)
    print(f"  store-metrics.json           {size:>9,} bytes  items={len(store_metrics['items'])}")

    anomalies = capture_paginated(client, "/anomalies")
    size = write_json("anomalies.json", anomalies)
    print(f"  anomalies.json               {size:>9,} bytes  items={len(anomalies['items'])}")

    dashboard = capture_single(
        client,
        "/dashboard-summary?start_date=2025-01-01&end_date=2025-12-31",
    )
    size = write_json("dashboard-summary.json", dashboard)
    print(f"  dashboard-summary.json       {size:>9,} bytes")

    # Asked for the store-metrics window alone, then trimmed the same way
    # (a no-op unless the two tables end on different days). Anomalies are
    # captured whole: they are sparse and small.
    dates = [row["date"] for row in store_metrics["items"]]
    first, last = min(dates), max(dates)
    department_metrics = trim_to_last_days(
        capture_paginated(client, f"/department-metrics?start_date={first}&end_date={last}")
    )
    size = write_json("department-metrics.json", department_metrics, compact=True)
    print(
        f"  department-metrics.json      {size:>9,} bytes  "
        f"items={len(department_metrics['items'])}"
    )

    dim_stores = capture_single(client, "/dim-stores")
    size = write_json("dim-stores.json", dim_stores)
    print(f"  dim-stores.json              {size:>9,} bytes  items={len(dim_stores)}")

    detection_quality = capture_single(client, "/insights/detection-quality")
    size = write_json("insights-detection-quality.json", detection_quality)
    print(
        f"  insights-detection-quality.json {size:>6,} bytes  "
        f"floor={'holds' if detection_quality['contract']['passes'] else 'broken'}"
    )

    too_big = [
        f"{path.name} ({path.stat().st_size:,} bytes)"
        for path in sorted(FIXTURES_DIR.glob("*.json"))
        if path.stat().st_size > MAX_FIXTURE_BYTES
    ]
    if too_big:
        sys.exit("Fixtures over 1 MB, which the portal does not load: " + ", ".join(too_big))


if __name__ == "__main__":
    main()

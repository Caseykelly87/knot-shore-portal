/**
 * Architectural decisions made during the platform build. Each entry
 * follows a consistent shape so the index page renders uniformly.
 *
 * Two shapes coexist:
 *  - Short-form entries: decision, rationale, cost, revisitWhen.
 *  - Deep-treatment entries: problem, decision (what I chose), rejected,
 *    cost (read as "Tradeoff accepted"), revisitWhen (read as "When this
 *    breaks down"), and an optional honestNote. Deep entries omit rationale
 *    because `problem` and the decision text together carry that load.
 *
 * The renderer chooses shape based on whether `problem` is present.
 * Decisions are grouped into categories for navigability.
 */

import {
  API_BUNDLED_CHAIN,
  BACKUP_SCHEDULE_UTC,
  DAILY_DISPATCH_UTC,
  ETL_CANONICAL_CHAIN,
  FAILED_RUN_ISSUE_TITLE,
} from "@/lib/about/platform-facts";
import { DETECTION, caughtText, falsePositiveText, floorsText, perThousandText, scopeText } from "@/lib/about/detection-figures";
import { ruleLabel } from "@/lib/rule-catalog";

export interface DecisionEntry {
  title: string;
  decision: string;
  cost: string;
  revisitWhen: string;
  rationale?: string;
  problem?: string;
  rejected?: string;
  honestNote?: string;
}

export interface DecisionCategory {
  name: string;
  description: string;
  entries: DecisionEntry[];
}

export const DECISIONS: DecisionCategory[] = [
  {
    name: "Architecture",
    description: "Decisions about the structural shape of the platform.",
    entries: [
      {
        title: "Two-mode demo as first-class",
        problem:
          "The platform needs a clone-and-demo path that works without infrastructure alongside a production path that reads live data, and a deployment that is partly configured must not look fully configured.",
        decision:
          "Both the API and the portal support offline mode (bundled fixtures) and online mode (live data). On the API the grocery data comes from Postgres when `DATABASE_URL` is set and the landing tables have rows (each summary is one statement against a dbt mart, and its `served_from` says `mart`, `landing` or `fixture`); otherwise files are served, and each of the five resolves on its own: if its `*_PATH` variable (`STORE_METRICS_PATH`, `DEPARTMENT_METRICS_PATH`, `ANOMALY_FLAGS_PATH`, `DIM_STORES_PATH`, `DETECTION_QUALITY_PATH`) points at an existing file it is read live, otherwise the bundled copy is read. `/health` lists each data set's source and whether it is readable, plus an overall mode of `database`, `live`, `fixture` or `mixed`, and the startup log line warns whenever the mode is a file mode other than `live`. The portal switches on `API_MODE`: offline its page loaders import the API's captured summary responses, online they read the API's summary endpoints through Next's data cache.",
        rejected:
          "All-or-nothing resolution (live only when every path is set), which silently served fixtures for a file that was configured correctly. Failing at startup on partial config, which would block local work that points one path at a custom file. Live-only operation, which is fragile for a demo.",
        cost:
          "Two code paths to maintain in the portal's fetchers and route handlers. A mixed deployment is legal, so correctness depends on someone reading `/health` or the startup warning.",
        revisitWhen:
          "At any scale where a mixed deployment would be a real incident: there, production should refuse to start unless the mode is `database`.",
        honestNote:
          "Per-file fallback is the right default for a demo and a risky one for production. The production answer is [alerting on operational signals](/about/operations#alerting-on-operational-signals), keyed on `mode` not being `database`, `served_from` not being `mart` or `on_target` being false.",
      },
      {
        title: "Cached pages revalidated by the pipeline",
        problem:
          "In the live setup the data changes once a day, when the pipeline job loads the previous day. The API on Cloud Run scales to zero, so a page that calls it on every visit pays a cold start on many of them, and a page that renders per request has nothing to show when the API is down.",
        decision:
          "Online, page loaders call the API's aggregate endpoints directly (one or two requests per page) and cache each validated result under one tag with `unstable_cache`; a malformed answer or one the API served from its own fixtures is not cached. The dashboard, indexes and detection-quality pages and every store and department drilldown are prerendered, re-rendered at least hourly from the cached results without calling the API, and rendered from the API again when the daily job calls `POST /api/revalidate` with a shared secret. The exceptions page renders on each request, because its view is in the URL; each view's API answer is cached under the same tag. The route checks the API's `/freshness` first and leaves the cache alone when the API is down, serving its own fixtures, or mid-run; otherwise it calls `revalidateTag()` and answers 200, and the job must then request each prerendered page and check that it came from the database with the new date. A page load waits at most 20 seconds for the API, long enough for the API and its database to start from zero; on failure it is built from the captured API responses, says so on the page, and is rendered from the API again on the first visit after 5 minutes. Each data page shows its source, its data-through date and a stale badge judged at render time against the Chicago date.",
        rejected:
          "Rendering every request against the API (`no-store`), which made every visit depend on a cold API. Time-based revalidation every few minutes, which renders pages that cannot have changed and still shows stale data for up to the interval after a run. Calling the portal's own `/api/*` routes from the loaders, which needs the request's host and so stops pages from prerendering. A footer badge for fallback, which cannot work because the layout renders before the page reads its data.",
        cost:
          "The route expires the tag at once (`revalidateTag` with `{ expire: 0 }`), so Next drops a page as soon as its tag is revalidated, and a render that failed would have nothing older to fall back on; the freshness check, the fixture fallback and the job's warming check exist for that. Warming sits with the job, not the route, because `revalidateTag` takes effect only after a route handler returns and the only way around that is an internal Next API. An hourly re-render per prerendered page. One more secret to share between the job and the portal.",
        revisitWhen:
          "If data arrives more often than daily, or per-store pages need to update independently: then tags per store or per page, or time-based revalidation, become worth their cost.",
      },
      {
        title: "Online mode for the public deployment, with fixtures as fallback",
        problem:
          "The public site should show the platform as it runs, with the data the daily job loaded, and still answer every visitor. Every hosted service is on a free tier: the API on Cloud Run scales to zero and the Neon database suspends when idle, so the first request after a quiet spell is slow.",
        decision:
          "The Vercel portal runs with `API_MODE=online` and reads the API on Cloud Run, which reads the Neon database the daily job loads. Pages are prerendered and cached until the job revalidates them, so most visits do not wait on the API. A page that cannot get an answer from the API is built from the captured API responses and says so. `API_MODE` defaults to offline, so a fresh clone runs with no settings. Each page loader in `lib/` checks the mode: offline it imports the captured response directly; online it calls the API's summary endpoints and caches the responses. The view models and components are the same in both modes.",
        rejected:
          "Keeping the public site in offline mode, which never fails but shows a fixed snapshot and nothing of the pipeline. Rendering every request against the API, which makes visitors wait on cold starts. A second, offline deployment beside the live one, which doubles what has to be kept in step.",
        cost:
          "Three hosted services, one daily job and the secrets shared between them. A page rendered while the API is cold or down waits several seconds or falls back to the fixtures. The fixtures cover only the frozen window and change only when the canonical regeneration sequence runs and they are recommitted.",
        revisitWhen:
          "If the free tiers make the public site fall back often: then a minimum API instance, or the public site back in offline mode, which needs only `API_MODE` unset and a rebuild.",
        honestNote:
          "Offline mode imports the captured responses directly with a dynamic import instead of fetching the portal's own routes. A server fetcher that calls `headers()` to build a base URL and self-fetch `/api/*` fails under Vercel's partial prerender, and it also keeps the pages from prerendering. The loaders avoid both: neither branch reads the request, so pages are static in both modes. The lessons page tells how I found this.",
      },
      {
        title: "Offline mode replays captured API responses",
        problem:
          "Offline mode, and a page that falls back because the API failed, must show the API's figures without an API. The portal used to compute them itself: TypeScript shapers summed the store-day and department-day rows (58,421 department rows, about 12 MB of JSON) with the API's rules, and parity tests held the two together. That made a third copy of every aggregate, after the dbt marts and the API's own fallback, and a rule change had to be made in each.",
        decision:
          "Offline mode and the fallback read the API's own `/summary/*` responses for the frozen 2024 to 2025 window from `fixtures/api-snapshots`, written with a manifest of SHA-256s by the API's export script, and map them with the same function as a live answer. A test checks the folder against its manifest, the payload types are generated from the API's OpenAPI document, and the store and department ids the build prerenders and the daily job warms are generated from the snapshots. The row fixtures stay only because the `/api/*` proxy routes serve rows offline.",
        rejected:
          "Keeping the shapers and their parity tests: correct, but every aggregate rule lived in three places. Starting the API during the portal's build to read its answers: puts Python and the API in the portal's build. Dropping offline mode: a fresh clone would show nothing without an API, and the public site would have no fallback.",
        cost:
          "The snapshots cover only the frozen window and have to be exported again, and the ids regenerated, whenever the API's summaries or the canonical change. The change between two periods is still computed here from the rounded period figures, as it is online, so it can differ from a computation on unrounded sums at the sixth decimal (the dashboard's labor cost change: 0.011671 against 0.011668); the page shows one decimal of a percent. The department rows file stays in the repo for `/api/department-metrics`.",
        revisitWhen:
          "If the proxy routes are retired or stop needing an offline answer: then the row fixtures can go. If offline mode needs a window other than the frozen one: then the snapshots would be exported from that window's data.",
        honestNote:
          "Before each shaper was removed, a test proved that its snapshot gave the same view from the old row fixtures, rounded as the API rounds; the shaper and that test were then deleted together, so the history shows the proof.",
      },
      {
        title: "Source-adapter / transform separation in ETL",
        decision:
          "The ETL repo's grocery ingestion strictly separates source-format-aware code (sim_ingest.py) from source-format-agnostic transform code (sim_transform.py).",
        rationale:
          "If the sim engine ever changes its CSV layout, only sim_ingest.py needs updating. The transforms operate on typed in-memory records and don't know whether the data came from CSV, JSON, or Avro. This boundary is the basic discipline of pipeline engineering.",
        cost:
          "An extra translation layer (raw rows -> typed records). Slight verbosity in the type definitions.",
        revisitWhen: "Never. This is foundational pipeline architecture.",
      },
      {
        title: "Daily aggregates only",
        decision:
          "The platform operates at daily grain. No real-time data, no streaming, no SSE/WebSockets.",
        rationale:
          "Stakeholder dashboards answer end-of-day questions, not minute-by-minute questions. The simulated retail data is daily, and the macro series (FRED, BLS and ERS) are monthly, quarterly or annual, so nothing in the platform needs a finer grain. Adding real-time would multiply complexity without serving a real user need.",
        cost:
          "The platform cannot answer questions like 'what is happening right now.' Acceptable given the user audience.",
        revisitWhen:
          "Operations users (not stakeholder users) become a target audience.",
      },
      {
        title: "Static-band rules over ML for detection",
        problem:
          `Anomaly detection on retail data invites ML: seasonal baselines, fitted per-store distributions, multivariate outlier scores. The actual constraints were narrower: every flag has to answer "why was this flagged" with a range an operator can read, and the bands were derived on the ${ETL_CANONICAL_CHAIN} chain: 8 synthetic stores over two years.`,
        decision:
          "Detection is nine rules with thresholds in `config/detection_rules.yaml`, not a model. Six read store-day metrics: revenue, labor cost share, average ticket and transactions against bands (labor and ticket per store profile), sales against the same weekday 364 days earlier, and a z-score against the store's previous 28 days. Three read the department grain: exactly 10 department rows with no repeats, every department margin inside its band (promoted and regular rows have separate bands), and department sales adding up to the store total within $1. Every band is derived by `scripts/derive_thresholds.py` from the store-days with no injected anomaly, at 0.1% tails, so the values in the file are reproducible. All nine write the same `anomaly_flags` schema with the value and band edges that triggered them.",
        rejected:
          "Per-store fitted models or seasonal decomposition, which have no real history to learn from here. Isolation Forest or autoencoders, which would look impressive and explain nothing. Hand-picked round-number bands, which flood false positives on ordinary busy days and have no stated basis.",
        cost:
          "The value bands carry no day-of-week or seasonal adjustment, so they are wide, and about 0.2% of ordinary store-days fall outside each by design. They are fitted to this sim's clean days and would need their own derivation on real data. The sim injects no store-day value anomalies, so the six value rules cannot be scored at all; their flags are unlabelled outliers.",
        revisitWhen:
          "Real retail data, where seasonality and promotions would need empirical baselines per store and metric instead of one band per profile.",
        honestNote:
          "ML here would have been theater: a learned classifier reproducing a learned distribution on synthetic data. The honest weakness of the rules is different: their thresholds are derived from the same sim data they are evaluated on, which the detection report states in its scope.",
      },
      {
        title: "Detection contract thresholds",
        problem:
          "The detection layer needs a pass/fail bar that `scripts/evaluate_detection.py` can check on every regeneration, so that a change which quietly breaks one rule fails instead of passing unnoticed, and a way to see how the rules hold on data they were never fitted on.",
        decision:
          `Per-rule floors: ${floorsText()}. They are checked on the training seed, on a holdout seed over the same dates, and on the year after the last fit, generated with the training seed. A floor broken on either seed fails the ETL's build; the later year is shown as pass or fail and never fails it, because that year is where drift is expected to show. The floors live in the ETL's report only, and the API reads its verdict from the report's checks. On ${scopeText()}, the report this portal shows, the scored rules catch ${caughtText(DETECTION.training)} and flag ${falsePositiveText(DETECTION.training)}, and [the detection-quality page](/about/detection-quality) shows every check.`,
        rejected:
          "Keeping one global floor (recall at least 0.35, false-positive rate at most 0.10) over the three scored rules: it sat far below what the rules reach, so one rule could break while the others carried the average. Applying recall to the value rules, which have nothing injected to find. Refitting the bands on a later year to score an earlier one, which would move every live threshold and flag.",
        cost:
          `The floors sit close to what the rules reach, so a real regression fails the build, but a change in the sim's anomaly sizes could too, and the floors would then be revisited with the fit.${DETECTION.timeHoldout ? ` On the year after the last fit the same rules catch ${caughtText(DETECTION.timeHoldout)} and flag ${falsePositiveText(DETECTION.timeHoldout)}` : ""}${DETECTION.drift.length > 0 ? `, but ${DETECTION.drift.map((d) => `the ${ruleLabel(d.rule).toLowerCase()} flags ${perThousandText(d.perThousand)} clean store-days per 1,000, above its ceiling of ${d.ceiling}`).join(", ")}: the sim raises labor cost each January, and the band fitted on the year before does not include the step. The rule is left unrefit on purpose until real data from the new year exists.` : "."}`,
        revisitWhen:
          "When real data from the new year exists (refit the labor band), or when the evaluation uses a sim configuration with a different anomaly mix, rate or size range.",
        honestNote:
          "The later year is generated by the sim ahead of the calendar, so it tests the rules against the sim's own drift, not against unknown real behaviour. The thresholds are still fitted on the same sim they are scored on, which the report states in its scope.",
      },
      {
        title: "Paired-year canonical",
        decision:
          "The canonical fixtures contain both 2024 and 2025 data, not just the demo window.",
        rationale:
          "Year-over-year comparison is a natural question for these dashboards. Two full years (2024-01-01 to 2025-12-31) let the store drilldown chart 2025 against 2024, the dashboard compare the latest three months with the same months a year earlier, and the yoy_comp rule compare each day with the same weekday 364 days earlier.",
        cost:
          "Canonical size doubles; the five canonical files total about 790KB. The yoy_comp rule only has a comparison day from 2024-12-30 onward, so it fires only in 2025 (18 store-days on the current canonical).",
        revisitWhen:
          "If a third year is needed, or if the canonical grows past ~50MB.",
      },
    ],
  },
  {
    name: "Data integrity",
    description:
      "Decisions that govern how data flows through the platform without losing identity or coherence.",
    entries: [
      {
        title: "A copy of the canonical files in each repo",
        problem:
          "A demo of the API needs working data. Three options: bundle test data and treat the API as standalone; require the user to run the full upstream pipeline first; keep data out of git and require a separate data-loading step.",
        decision:
          `Each repo carries the files it needs, so it can be cloned and run alone. The ETL's \`data/processed/canonical/\` holds five files for the ${ETL_CANONICAL_CHAIN} chain: four parquet files and \`detection_quality.json\`. The API's \`app/fixtures/\` holds the same five files built for the ${API_BUNDLED_CHAIN} chain, so the two folders hold different data. Each is reproducible on its own: the platform's byte-identity check rebuilds both chains' files from the sim with the ETL's build script and compares each with the copy committed for that chain, and a test in the API pins the SHA-256 of each of its files. The portal holds no parquet: its \`fixtures/api-snapshots/\` are the API's summary responses with a manifest of SHA-256s, its other \`fixtures/\` are row responses captured from the API for the \`/api/*\` routes, plus a hand-written \`health.json\`.`,
        rejected:
          "Storing in S3 or a database that the API populates on startup: too much infra for a demo. Generating fixtures on API boot from a checked-in sim engine seed: would couple the API to the sim engine as a runtime dependency. Keeping them out of git entirely: the canonical state would be invisible in PR diffs.",
        cost:
          "Parquet does not diff in PRs, and a regenerated chain reaches the portal in order: its parquet files, then the API's hash pins, then the portal's snapshots and captured JSON. The ETL's five files total about 790KB and the API's about 2MB, so the disk cost is small.",
        revisitWhen:
          "When a chain's files grow past a few tens of MB, or a sixth repo needs the data. The largest file is the API's department_daily_metrics.parquet, about 1.6MB.",
        honestNote:
          "The checks are what make this work, not discipline: the platform's rebuild fails on a copy that the sim and the ETL's code no longer produce, the API's hash test fails on a changed file, the ETL's test fails if fresh detection differs from the committed flags, the portal's snapshot test fails on a file that does not match its manifest, and the portal's contract test fails if the detection report and the flags describe different datasets.",
      },
      {
        title: "Anomaly_log boundary",
        problem:
          "Detection metrics (recall, false-positive rate) need ground truth. But if the detector knows the ground truth, it isn't detecting; it's looking up. The temptation to \"just join the anomaly log into the detection output\" is real because it makes evaluation trivial.",
        decision:
          "The sim engine's `anomaly_log.csv` is the answer key. Two files in the ETL read it, both under `scripts/`: `evaluate_detection.py`, to score the rules, and `derive_thresholds.py`, to leave injected store-days out when it sets the bands. The detection rules in `src/` never read it, and the package runs without it.",
        rejected:
          "Encrypting or obfuscating the log: no real benefit; the contract is for the engineer, not an attacker. Moving the log out of the repo entirely: would make CI testing harder. Splitting the sim engine into \"generator\" and \"diary writer\" subprocesses: overkill.",
        cost:
          "Enforcement is a convention: nothing automated stops detection code from importing the log. And the threshold script's use of it means the bands are fitted to this sim's clean days, so the evaluation is a regression check, not an accuracy estimate; the report says so in its scope.",
        revisitWhen:
          "If the team grows past one engineer, or if detection rules become complex enough that the temptation grows. At that point a stricter mechanical enforcement, a lint rule or a CI grep check, would be needed.",
        honestNote:
          "I felt the temptation. The eval script lives in `scripts/` specifically so I could rationalize \"but this is just for measurement\" without it leaking into the package. The boundary works because I named it and put the resolution in the directory structure, not because I had discipline.",
      },
      {
        title: "Keyed random streams per seed, date, stage and store",
        problem:
          "The sim has to regenerate any single date without shifting the dates around it, give the same bytes for a date whether it was written by `run` or `backfill`, and keep stores and stages from sharing random draws.",
        decision:
          "Every random number comes from `np.random.default_rng(SeedSequence([global_seed, date.toordinal(), stage, store_id]))` in `seeding.py`. `stage` is a named constant (Stage 1 noise, anomaly injection, promotion schedule); Stage 2 draws nothing and reuses Stage 1's noise. SeedSequence hashes the whole key, so neighbouring keys give unrelated streams. A date depends only on the seed and the date; adding or reordering a store leaves the others unchanged; seed 43 on one day shares no draws with seed 42 on the next. Output is written with LF line endings on every OS, so the bytes also match across platforms.",
        rejected:
          "A single RNG walking forward through the dates, where fixing one date changes every date after it. Adding offset constants to a per-date seed, where offsets one apart collide with the next day's seed and the anomaly and realism streams overlap across consecutive days.",
        cost:
          "The key always has four parts, because SeedSequence pads short keys with zeros and `[a]` would equal `[a, 0]`; chain-wide streams use store slot 0. Byte identity still depends on the numpy and pandas versions.",
        revisitWhen:
          "If injection ever needs state across dates, such as exactly one anomaly per store per week, which independent per-date streams cannot express.",
        honestNote:
          "The first scheme was `global_seed + ordinal` with offsets of +1,000,000 and +999,999 per stream. Offsets one apart, with ordinals that also step by one, meant one stream on a given day reused another stream's seed from the day before. Hashing a structured key removes the arithmetic that made that collision possible.",
      },
      {
        title: "Mirror-don't-modify when adding new grains",
        decision:
          "When new data grains or features are added, existing code paths stay byte-identical. New functions, schemas, and endpoints are added alongside rather than parameterizing existing ones.",
        rationale:
          "Department-grain ingestion didn't generalize the existing store-grain functions; it added load_department_sales alongside load_store_summaries. The /department-metrics endpoint mirrors /store-metrics rather than parameterizing one shared function. This trades duplication for explicitness: every existing test continues to pass byte-identically because no shared code changed.",
        cost:
          "More duplication than a maximally generic design would have. Some patterns appear three or four times.",
        revisitWhen:
          "If a fifth or sixth grain is added and the duplication tax exceeds the explicitness benefit.",
      },
    ],
  },
  {
    name: "Deliberate non-features",
    description:
      "Things the platform deliberately does not do, and the reasoning for each.",
    entries: [
      {
        title: "Authentication at the infrastructure layer",
        decision:
          "Authentication is handled at the infrastructure layer; the portal itself has no login, session management, or per-user state.",
        rationale:
          "The deployment pattern this targets is internal analytics tooling at 50-200 users, served inside a corporate network or behind a reverse-proxy auth boundary like NGINX with auth_request, Cloudflare Access, or an OAuth2 proxy like oauth2-proxy. At that scale and shape, application-layer auth is the wrong layer: every other internal tool in the same network already has identity, sessions, password reset, and SSO integration solved at the proxy, so duplicating that work in this app adds a second identity store to maintain for no gain in posture. The data model doesn't pull in the other direction either. Every endpoint serves the same data to every caller: no per-user state, no row-level security, no auth-driven content differentiation that an auth layer would need to drive.",
        cost:
          "The portal is not multi-tenant-safe. Deployment must include an [auth boundary at the infrastructure layer](/about/operations#authentication). Reverse-proxy auth also requires consuming whatever principal header the proxy injects (typically `X-Forwarded-User` or `X-Forwarded-Email`) and surfacing it in structured logs alongside `X-Request-ID`. That wiring isn't in the platform today; the request middleware propagates correlation IDs but doesn't capture a principal. Adding it would be a small middleware extension at the moment of first proxied deployment, not architectural work.",
        revisitWhen: "If the portal needs to serve external users or per-user customization.",
      },
      {
        title: "No sign-in on this site",
        decision:
          "The public pages have no sign-in and no user roles. Anyone can open every page without an account. The one signed-in part is exception triage at `/triage`, kept on its own path ([signed-in triage on its own path](/about/decisions#signed-in-triage-on-its-own-path)).",
        rationale:
          "A portal like this would normally sit behind a company login, as described in [authentication at the infrastructure layer](/about/decisions#authentication-at-the-infrastructure-layer). The project is about the data pipeline and the analytics, the data is synthetic, and an open site lets a reviewer see everything without an account.",
        cost:
          "The public pages would not be safe to point at real data. Nothing here is personal or confidential, so the cost is only that a company login in front of the analytics is described and not built.",
        revisitWhen: "If the site is pointed at data that is not synthetic.",
      },
      {
        title: "No write paths",
        decision:
          "Every public API endpoint is GET, and the public pages accept no input. The one write path is signed-in triage: acknowledging a flag, setting its status and adding a note, through the API's `/triage` routes, called only by the portal's server for a signed-in user ([signed-in triage on its own path](/about/decisions#signed-in-triage-on-its-own-path)).",
        rationale:
          "The platform renders analytics derived from the data pipeline; the analytics accept no user input that affects business state. Triage state is the user's own work about a flag, kept beside the data and never written into it, so the marts and every public figure stay the pipeline's alone.",
        cost:
          "Saved views, comments on stores or anything else a user would write needs the same machinery as triage: a sign-in, a per-user check in the database and an audit trail.",
        revisitWhen: "When another user-state feature becomes a target.",
      },
      {
        title: "No SKU-level analysis",
        decision:
          "The data is aggregated at department-grain. SKUs (individual products) are not modeled.",
        rationale:
          "SKU-level analysis requires fundamentally different storage (millions of rows per day instead of tens of thousands), different UI affordances (search-and-filter for thousands of items), and different business questions. The platform's audience is regional managers, not category buyers.",
        cost:
          "Cannot answer 'which products drove the increase' questions. Department mix is the finest available grain.",
        revisitWhen: "When category-level audience needs the platform.",
      },
      {
        title: "Scheduling by Cloud Scheduler and GitHub Actions, no orchestrator",
        decision:
          "The daily job is one GitHub Actions workflow in the platform repo. Google Cloud Scheduler dispatches it at " + DAILY_DISPATCH_UTC + " and the run records its trigger; GitHub's own schedule at " + BACKUP_SCHEDULE_UTC + " is the backup, and skips the dbt build and the page refresh when there is nothing to load and the data is on target. The macro pipeline (`python -m src.main` in the ETL) is incremental, safe to rerun, and runs inside the job without blocking the grocery load. There is [no orchestrator](/about/operations#an-orchestrator-and-an-alert-on-failure).",
        rationale:
          "One load a day with ordered steps does not need Airflow or Prefect, which would add a service to host and keep running on a free tier. Two independent triggers cover the case where one is late or fails, and a run lock in the database stops two runs from building at once.",
        cost:
          "Both triggers are best effort, so a day can load late, and a late run that succeeds alerts no one. A failed or cancelled run opens or updates a \"" +
          FAILED_RUN_ISSUE_TITLE +
          "\" issue in the platform repo, which GitHub emails to watchers; a dispatch Cloud Scheduler fails to deliver raises a Cloud Monitoring email alert the owner sets up with a script. That alert also catches an expired dispatch token or a workflow GitHub disabled after 60 days without a commit, since either makes the dispatch fail; the runbook keeps dated reminders so both can be handled before it fires. No per-task retries.",
        revisitWhen:
          "If there are several jobs with dependencies between them, or a failed load has to page someone.",
      },
      {
        title: "No shared cache",
        decision:
          "No Redis or Memcached. The API answers each summary with one statement against a dbt mart and keeps the result in process, keyed on the latest pipeline run; its row endpoints filter and page in SQL. The portal caches pages and API responses in Next's own cache until the pipeline revalidates them (see Cached pages revalidated by the pipeline).",
        rationale:
          "The marts hold the aggregates already, so a summary is one read of a small table and the portal serves cached pages in front of it. A shared cache would optimize a non-bottleneck.",
        cost:
          "Each API instance holds its own cache and each cold instance starts empty, so the first requests after a deploy or an idle spell read the database. Invisible at low concurrency.",
        revisitWhen:
          "If the API serves enough concurrent traffic that recomputation cost matters, or if response latency becomes user-visible.",
      },
    ],
  },
  {
    name: "API design",
    description:
      "Decisions about how the API exposes data and what its contracts look like.",
    entries: [
      {
        title: "200-row API limit",
        decision:
          "Every paginated endpoint enforces a 200-row maximum on the limit query parameter.",
        rationale:
          "200 rows is large enough that a filtered query often fits one page (a single store-year is 365 rows, two pages; the typical store-day has 10 departments). When pagination IS needed, 200 rows is small enough to keep response payloads under 100KB. The cap is enforced via Pydantic validation; queries with limit > 200 return 422.",
        cost:
          "Capture scripts and bulk readers must paginate. The anomaly fixture (1,199 rows) is captured across 6 pages of 200. The portal's pages read the summary endpoints instead; `/summary/exceptions` takes up to 1,000 flags per request, and the exceptions page asks it for 50 at a time.",
        revisitWhen:
          "If a future endpoint needs to return more than 200 rows in a single response and pagination is a meaningful UX cost.",
      },
      {
        title: "ZIP and county_fips as zero-padded strings",
        decision:
          "The /dim-stores endpoint serializes ZIP codes and county FIPS as 5-character zero-padded strings, even though the parquet stores them as int64.",
        rationale:
          "These fields are identifiers, not numbers. Arithmetic on a ZIP code is meaningless. Zero-padded strings round-trip correctly for entries with leading zeros (none in the current St. Louis-area data, but plausible for future expansion). The API service layer coerces from int64 to string at the contract boundary.",
        cost:
          "API service layer has explicit coercion logic. Schema declares str types; conversions are tested.",
        revisitWhen: "Never. This is the right shape for identifier fields.",
      },
      {
        title: "Department names embedded portal-side",
        problem:
          "Department names are referenced in three places: sim engine config, ETL transforms, and portal display. They could be served as reference data through the API. The question is whether the round-trip cost of an endpoint earns its keep at this scale.",
        decision:
          "The 10 department names are hardcoded as a TypeScript constant in the portal (`lib/dim-departments.ts`), not exposed through an API endpoint. The file carries a comment that says \"Keep in sync with the sim engine's department list.\" Departments are stable reference data; the names won't change in this build.",
        rejected:
          "Adding `/dim-departments` to the API and a portal fetcher to populate it: 10 strings; the round-trip cost in build, test, and maintenance exceeds the value. If a future phase needs server-side department names, the endpoint can be added following the `/dim-stores` pattern.",
        cost:
          "Three places that have to stay in sync. If the sim engine ever changes department names, the portal needs a code change. The list is short enough that the change is a one-line edit.",
        revisitWhen:
          "If the department taxonomy ever changes, or if a non-portal consumer needs the names. At that point an endpoint becomes worth the cost.",
        honestNote:
          "This is one of the calls where \"the right architectural answer\" (look up reference data through an API) is the wrong practical answer (10 strings, never changes, three minor edits if it ever does). I accepted the coupling rather than build infrastructure that wasn't earning its keep.",
      },
      {
        title: "Description synthesis client-side",
        decision:
          "The API's anomaly schema doesn't include a description field. The portal synthesizes a human-readable description from rule_id, actual_value, and the expected band thresholds.",
        rationale:
          "The API exposes the diagnostic data (actual, expected_low, expected_high, distance, severity_score). Composing that into prose is a presentation concern, not a data concern. Different consumers might want different prose conventions.",
        cost:
          "The portal carries a copy of the ETL's rule knowledge in `lib/rule-catalog.ts`: each rule's label, unit and a description of what it checks. `lib/anomaly-format.ts` turns a flag into a sentence with it, for /exceptions and the store drilldown alike. A test checks the catalog against the rule ids the API accepts and every rule id in the bundled flags, and each rule has a test that pins its sentence. A new ETL rule still needs a portal change to read well.",
        revisitWhen:
          "If a non-portal consumer needs descriptions and re-implements the synthesis. At that point, exposing description from the API may be cheaper.",
      },
    ],
  },
  {
    name: "Portal frontend",
    description: "Decisions about how the Next.js portal is built.",
    entries: [
      {
        title: "Signed-in triage on its own path",
        problem:
          "Exception triage (acknowledging a flag, setting its status, keeping notes, with an audit trail) needs to know who the user is. The public pages are prerendered, served from Vercel's cache and set no cookie, and a sign-in added the usual way, with the provider wrapping the root layout and middleware on every route, would make every page read a cookie and render per request.",
        decision:
          "Triage lives under `/triage` and nowhere else. Sign-in is Clerk, configured as a secondary application on knotshore.caseykelly.dev. `proxy.ts` matches `/triage/:path*` only; `ClerkProvider` wraps `app/triage/layout.tsx` only; every Clerk import and cookie read is in `app/triage`, `lib/auth` or `proxy.ts`, which a test checks by scanning the source, and a check after the build in CI fails when a public page stops being prerendered or loads Clerk. Triage is off (404, with Clerk never set up) unless `TRIAGE_ENABLED` is true, so builds and CI need no keys. In production a `/triage` request on the Vercel address gets a 308 to the canonical address, because Clerk's production instance cannot run on `*.vercel.app`. The portal's server calls the API's `/triage` routes with the user's session token and `no-store`; the browser never calls them, and the database's row-level security decides what each user may do. A status change carries the version the user read, and a stale one is refused with the state now, which the page shows. Visitors without an account get a 24 hour demo sandbox through Clerk's own sign-up flow, so its bot protection runs.",
        rejected:
          "The provider in the root layout with middleware on every route, which turns every page dynamic and sets cookies on visitors who never sign in. Calling the API from the browser with the token, which puts the token in client code and needs CORS for credentials. Neon Auth, which ties the sign-in to the database vendor.",
        cost:
          "A second identity store to run (Clerk), keys per environment (production `pk_live_`/`sk_live_`, preview the development instance's `pk_test_`/`sk_test_`), and a canonical address that previews do not share, so a preview signs in against the development instance on its own address. Triage pages pay a cold API on every visit, since nothing is cached.",
        revisitWhen:
          "If the analytics themselves need per-user views: then the public and signed-in pages stop being separable by path, and the caching model has to change with them.",
        honestNote:
          "The demo's username and password are generated in the browser and never shown, so a demo user cannot sign back in after the session ends; the sandbox expires after 24 hours anyway.",
      },
      {
        title: "Recharts pinned to v2",
        decision: "package.json pins recharts to ^2. Not ^3 (the current major version).",
        rationale:
          "Recharts 3 is a major release with breaking changes. The chart components have no rendering tests, so an upgrade would mean checking every chart by eye for no visual gain.",
        cost:
          "Stuck on v2. Cannot use v3-only features. Long-term maintenance risk if v2 stops receiving security patches.",
        revisitWhen:
          "If v2 reaches end of life, or if v3 introduces a feature compelling enough to justify the rewrite.",
      },
      {
        title: "URL-synced filter state",
        problem:
          "A triage view needs to support shareable filtered links, browser back/forward navigation through filter changes, and surviving page refresh without losing the filter. React state alone solves none of these without additional plumbing.",
        decision:
          "The `/exceptions` page's filters and page number live in URL query params, and the URL is the model. The server page reads them (`lib/exceptions-query.ts` turns them into the API query and back into links); filter controls move the URL with `router.push` through the `useExceptionsFilters` hook, which has no state of its own; the pager is plain links. Shareable URLs work (paste a `/exceptions?severity=warning&page=2` link to a colleague). Browser back/forward navigation restores the prior view. Refresh preserves it.",
        rejected:
          "React state with manual URL serialization: would have needed both-way sync logic. A state library like Jotai or Zustand: overkill for one page's filter state. Search params with a `useState` mirror: creates two sources of truth.",
        cost:
          "Every filter change is a server render and, for a view not yet cached, an API request. Values the API would reject have to be dropped before they are sent, or a hand-edited URL would turn into an upstream failure. The URL gets long with many filters.",
        revisitWhen:
          "When filter state becomes complex enough that URLs become hostile: 15+ params with serialized objects. At that point a state library plus a URL-sync layer makes sense.",
        honestNote:
          "This is a pattern I'd seen described but hadn't used at scale. It worked the first time and was less code than I expected. The biggest surprise was how clean the test surface is: the URL-to-query mapping is pure, so its tests live in `exceptions-query.test.ts` and never touch React.",
      },
      {
        title: "Server-side filters and paging for exceptions",
        problem:
          "The exceptions table is a triage view over every flag in the window. The API caps one answer at 1,000 flags, and the live chain had more than that on its first day, so a page that fetched one answer and filtered it in the browser could not reach the older flags, and sent every row it had in the HTML.",
        decision:
          "The page asks `/summary/exceptions` for one page of 50 flags with the severity, rule, store and date filters as query parameters. Each view's answer is cached under the data tag, so the pipeline's revalidation clears it with the rest. The API's severity counts and its rule and store values cover the whole window, so the filter controls keep every option. Offline, and when the API fails, `queryExceptionsSnapshot` answers the same query in the same shape and order from the API's snapshot, with every flag of its window taken from the bundled flag file. A date range outside the copy's dates is shown as unavailable, never as zero flags.",
        rejected:
          "Client-side filtering after one fetch: what the page did before, wrong once the flags outgrow one answer. Fetching every page on the server and filtering there: as many requests as pages, on every render. Hybrid (paginate on server, filter on client within the page): the filters would silently cover one page.",
        cost:
          "A filter change is a server render instead of an instant re-filter, and the first visit to a view can wait for the API. The table keeps the API's order instead of sorting by column, because a sort would order one page. Counts by rule or by month are not in the API's answer, so the page no longer shows them. The offline copy covers the frozen window only, so during an outage a range after it has no answer; the page says so.",
        revisitWhen:
          "When the counts by rule or month are wanted back (they need facets in the API's answer), or when offset paging gets slow on a much larger flag table (then keyset paging on date, store and rule).",
      },
      {
        title: "Module split for next/headers boundary",
        decision:
          "Data layer files with server-only imports are split from files containing pure types and utilities (importable from client components).",
        rationale:
          "Next.js refuses to bundle modules importing next/headers into client components, and other server-only imports (next/cache, the whole fixture set) do not belong in a browser bundle either. A client component importing the exceptions row type from a module that also exports fetchExceptionsPage would pull the loader in. The split is mandatory for any data layer with both a server loader and client-importable utilities.",
        cost: "Two files instead of one. Naming convention: -server.ts suffix for the server-only file.",
        revisitWhen: "Never. This is a Next.js architecture invariant.",
      },
      {
        title: "Charts as client components, pages as server components",
        problem:
          "The Next.js App Router supports both server and client components. The boundary affects which APIs are available (`next/headers` is server-only, `useState` is client-only) and where data fetching can happen. The choice has to balance which work happens on the server vs. which work ships to the browser.",
        decision:
          "Pages (`app/(dashboard)/page.tsx`, `app/stores/[id]/page.tsx`, `app/exceptions/page.tsx`) are server components that fetch data through `lib/*-data.ts` modules and pass shaped data as props to client components. The shape transformers are pure, no server-only imports, so they're unit-testable on their own. Charts (TopStoresChart, YearOverYearChart, SalesTrendChart) are client components because recharts uses browser APIs for SVG rendering. The boundary is clean: server fetches and shapes, client renders.",
        rejected:
          "SWR or React Query on the client: would have added a dependency and shifted fetching to client-side, defeating App Router's main feature. Pure server components for the charts: recharts requires a browser environment. Storing fetched data in a context: overkill for single-page data flow.",
        cost:
          "Two files for the exceptions data layer: `lib/exceptions-data.ts` (isomorphic; the row type, the row mapping and the offline query) and `lib/exceptions-data-server.ts` (server-only; the loader, which imports `next/cache` through the API client and the whole fixture set). Client components can import from the first; the second is server-only. This split is forced by server-only modules such as `next/headers` and `next/cache` being unavailable in client bundles. Every chart file starts with \"use client\"; components that do nothing interactive (KPI cards) stay server-side.",
        revisitWhen:
          "When data needs to be fetched dynamically client-side, such as polling or real-time updates. At that point the server-component pattern becomes the wrong shape and a state library would help.",
        honestNote:
          "The `next/headers` boundary caught me with a build error before I understood it. The split into `-server.ts` files was the second design, not the first. The discovery felt like fighting the framework before it clicked.",
      },
    ],
  },
  {
    name: "Engineering practices",
    description: "Decisions about how the code itself is written and maintained.",
    entries: [
      {
        title: "Conventional Commits",
        decision:
          "Commit messages use Conventional Commits prefixes (feat:, fix:, refactor:, docs:, test:, chore:, build:, data:) with an optional scope, and the body says why when it is not obvious.",
        rationale:
          "A searchable history where the kind of change is visible from the subject line.",
        cost:
          "Not enforced by tooling, and the older history is not uniform: some earlier commits use plain sentences.",
        revisitWhen:
          "If a changelog is ever generated from the history, at which point a commit-message check in CI earns its place.",
      },
      {
        title: "Tests first where they pin behaviour",
        decision:
          "New behaviour and every bug fix start, where it makes sense, with a failing test that states the rule in business terms; then the change. I won't claim the test always came first.",
        rationale:
          "Tests written after implementation tend to test the implementation rather than the behavior. Test-first forces the question 'what should this code do?' before 'how should this code do it?'",
        cost:
          "Slower for trivial code, where the setup outweighs the change.",
        revisitWhen: "Never.",
      },
      {
        title: "ExtraAdder in the structlog stdlib bridge",
        decision:
          "The Python repos that log through the stdlib bridge (the ETL and the API) include `structlog.stdlib.ExtraAdder()` in their shared processors.",
        rationale:
          "Without it, `logging.info('msg', extra={'k': 'v'})` silently drops the extra fields. The ETL's macro pipeline uses that pattern (a prose message plus structured fields), and library code in both repos logs through the stdlib.",
        cost:
          "Two configurators to keep aligned.",
        revisitWhen: "Never.",
      },
      {
        title: "globalThis singleton for portal metrics",
        decision:
          "The portal's prom-client Registry is cached on globalThis.__portalMetrics rather than imported as a module-level singleton.",
        rationale:
          "Next.js App Router bundles each route handler into a separate webpack chunk. Without globalThis caching, each route handler would create its own Registry instance, and metric increments from different routes wouldn't aggregate. The globalThis pattern is the documented Next.js workaround.",
        cost:
          "`lib/metrics.ts` casts `globalThis` to a type with the `__portalMetrics` slot, which is less ergonomic than a plain module singleton. On a serverless host every instance still has its own counters.",
        revisitWhen: "If Next.js changes its bundling model. Until then, this is required.",
      },
      {
        title: "force-dynamic on metrics route",
        decision: "app/api/metrics/route.ts exports const dynamic = 'force-dynamic'.",
        rationale:
          "Next.js 14 prerendered parameter-less GET handlers at build time by default, so without force-dynamic /api/metrics served a frozen build-time snapshot of zero counters. Since Next 15 a GET handler is not cached by default; the directive keeps that explicit, so the route re-evaluates on every request whatever the default.",
        cost: "The route is not prerendered. For a metrics endpoint, this is the correct behavior.",
        revisitWhen: "Never.",
      },
      {
        title: "Extract makeProxyRoute and fetchPaginated after the third copy",
        problem:
          "The dual-mode pattern (offline serves bundled fixtures, online proxies the upstream with a fixture fallback on failure) was a deliberate platform decision (see \"Two-mode demo as first-class\"). I implemented it once correctly in the first /api/* route handler, then copy-pasted the same ~60-line shape into each of the next five handlers. The same thing happened with pagination: the canonical 200-row-walker landed in lib/store-data.ts; lib/store-metrics-loader.ts and lib/exceptions-data-server.ts each grew their own inline paginators with the same shape; lib/dashboard-data.ts skipped pagination entirely and asked the upstream for limit=5000, which it caps at 200 and rejects with 422.",
        decision:
          "Extracted `lib/proxy-route.ts`'s `makeProxyRoute<T>(config)` factory and `lib/pagination.ts`'s `fetchPaginated<T>(base, path)`. Each `/api/*` route file is a config object naming its path, upstream path and fixture loader; `/api/health` adds a 503 body for an unreachable upstream (health is never replaced by a fixture) and a transform that drops path fields. The factory validates the request id, times out a hanging upstream and falls back to the fixture only when the upstream cannot be reached; error statuses pass through. The pagination helper extracted at the same time, `fetchPaginated`, was removed when the page loaders moved to the API's summary endpoints and stopped paging.",
        rejected:
          "Leave the duplication and add a unit test per route handler: would have caught the dashboard bug in the test gap (only store-metrics had a handler test, so the other five were uncovered), but adding five more 90-line copies of the existing test would have made the next refactor harder, not easier. Extract only the proxy pattern and leave pagination alone: would have left the dashboard bug in place and the three pagination copies in place; the abstraction effort doesn't earn its keep without addressing both. Move the X-Data-Source: fallback header to a separate observability channel: the response header stays the signal for external callers of the `/api/*` routes; pages report their own fallback on the page.",
        cost:
          "One module to maintain, lib/proxy-route.ts. The proxy-route abstraction is portal-specific; if a non-Next.js consumer ever needed similar behavior the factory shape wouldn't transfer directly.",
        revisitWhen:
          "If route-specific behaviour keeps accumulating in the config object (it already carries a fallback body and a response transform), splitting back to per-route handlers becomes the better shape.",
        honestNote:
          "External code review caught both the dashboard bug and the broader duplication pattern that produced it. I had written the second through sixth route handlers without noticing the shape was already three copies deep; the rule-of-three line was crossed quietly. The lesson isn't \"extract aggressively from day one\" (premature abstractions have their own tax) but \"when you've written the same shape three times, that's the cue to extract before writing the fourth.\" The bug in lib/dashboard-data.ts was the consequence of skipping that cue.",
      },
    ],
  },
];

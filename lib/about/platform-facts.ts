/**
 * Facts about the other repos that the about pages state. The portal
 * cannot read those repos, so each fact is kept here once, with the
 * command that checks it, and the pages render it from here instead of
 * writing it into the copy. tests/app/copy-facts.test.ts fails when the
 * copy (pages, about texts, READMEs) states one of these facts in a way
 * that disagrees.
 */

/**
 * The ETL's Alembic migrations, oldest first.
 * Check: `git -C <etl> ls-tree --name-only HEAD migrations/versions/`.
 */
export const ETL_MIGRATIONS = [
  { id: "0001", adds: "the macro warehouse" },
  { id: "0002", adds: "the grocery landing tables and the run log" },
  { id: "0003", adds: "a date index on the department table" },
  { id: "0004", adds: "the run log's trigger column" },
  { id: "0005", adds: "the chain's store places and the chain id on each run" },
  { id: "0006", adds: "how often each macro series is published" },
] as const;

/**
 * The time Cloud Scheduler dispatches the daily job, and the one GitHub
 * schedule kept as its backup.
 * Check: `scripts/setup_cloud_scheduler.sh` and the `cron` line in
 * `.github/workflows/daily-pipeline.yml` in the platform repo.
 */
export const DAILY_DISPATCH_UTC = "10:07 UTC";
export const BACKUP_SCHEDULE_UTC = "11:23 UTC";

/**
 * The platform's alerts: a failed daily run, a failed scheduler
 * dispatch, and the runbook's dated reminders.
 * Check: the `alert` job in `daily-pipeline.yml`,
 * `scripts/setup_scheduler_alert.sh` and the runbook's Alerts section.
 */
export const FAILED_RUN_ISSUE_TITLE = "Daily pipeline failed";

/**
 * The chains the two parquet copies hold. They are different chains, so
 * the copy never calls them the same bytes; the platform rebuilds each
 * from the sim and compares it with its own committed copy.
 * Check: `scripts/check_byte_identity.sh` in the platform repo.
 */
export const ETL_CANONICAL_CHAIN = "reference-8";
export const API_BUNDLED_CHAIN = "knot-shore";

/**
 * The day the live database switched to the knot-shore chain, which the
 * live site has shown since.
 * Check: the live-chain section of the platform README.
 */
export const LIVE_CHAIN_SINCE = "2026-12-10";

/** The service repos written in Python, each with structured JSON logs. */
export const PYTHON_SERVICE_REPOS = ["simulator", "ETL", "API"] as const;

import Link from "next/link";
import { formatIsoDate } from "@/lib/formatters";
import { API_BUNDLED_CHAIN, ETL_CANONICAL_CHAIN, LIVE_CHAIN_SINCE } from "@/lib/about/platform-facts";
import { describeChain, SNAPSHOT_CHAIN } from "@/lib/about/chain";
import { MermaidDiagram } from "@/components/about/MermaidDiagram";

export const metadata = {
  title: "Simulation engine: Knot Shore Portal",
  description:
    "How the sim engine generates the platform's data: seeding, the three stages, the margin model, injected anomalies and the output contract.",
};

const STAGE_FLOW_DIAGRAM = `
graph LR
  A[CLI: run / backfill] --> B[Resolve and check target dates]
  B --> C[For each date]
  C --> D[Stage 1<br/>base generation]
  D --> E{realism<br/>source?}
  E -->|database or fixture| F[Stage 2<br/>economic overlay]
  E -->|none or --no-realism| G[Skip Stage 2]
  F --> H[Stage 3<br/>anomaly injection]
  G --> H
  H --> I[Write DD.partial,<br/>then rename]
  I --> J[daily/YYYY/MM/DD/]
  C -.-> C
`;

const code = "bg-muted px-1 rounded";

export default function SimEnginePage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / Simulation engine
        </p>
        <p className="text-sm text-muted-foreground">
          <a
            href="https://github.com/Caseykelly87/Knot-shore-grocery-simulation-engine"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            View source on GitHub →
          </a>
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">Simulation engine</h1>
        <p className="text-lg text-muted-foreground">
          The synthetic data generator for the platform: daily store and department sales for
          each store of a chain and 10 departments, with injected anomalies and a log of each
          one.
        </p>
        <p className="text-sm text-muted-foreground">
          The chain is an input file: each store&apos;s profile, size, base revenue and opening
          date, with names and streets in a separate places file applied only when the dimension
          files are written. Two chains ship with it: {ETL_CANONICAL_CHAIN}, the original stores,
          and {API_BUNDLED_CHAIN}, the live chain since {formatIsoDate(LIVE_CHAIN_SINCE)}, whose
          frozen window has {describeChain(SNAPSHOT_CHAIN)}{" "}
          A store has rows only from its opening date.
        </p>
        <p className="text-sm text-muted-foreground">
          For the reasoning behind specific choices, see the{" "}
          <Link href="/about/decisions" className="underline hover:text-foreground">
            Decisions
          </Link>{" "}
          page; for the bugs that shaped them, see{" "}
          <Link href="/about/lessons" className="underline hover:text-foreground">
            Lessons
          </Link>
          .
        </p>
      </header>

      <section className="space-y-4" id="role">
        <h2 className="text-2xl font-semibold tracking-tight">Role in the platform</h2>
        <p>
          The sim engine is the upstream end of the grocery pipeline. It writes a tree of CSV
          files under <code className={code}>daily/YYYY/MM/DD/</code> (store summaries,
          department sales and an anomaly log per date) plus dimension files and a promotion
          schedule. That tree is the ETL&apos;s only grocery input, so every canonical parquet
          file, API response and portal number traces back to it.
        </p>
        <p>
          It is a command-line tool with no web surface and no required database. The same seed
          and date always produce the same bytes, on any machine and operating system, given the
          same numpy and pandas versions.
        </p>
      </section>

      <section className="space-y-4" id="stage-flow">
        <h2 className="text-2xl font-semibold tracking-tight">Three stages per date</h2>
        <MermaidDiagram
          source={STAGE_FLOW_DIAGRAM}
          id="sim-engine-stage-flow"
          title="Sim engine stages for one day, from the CLI command to the written date folder"
        />
        <p>
          <strong>Stage 1, base generation.</strong> A multiplicative waterfall: each
          store&apos;s base daily revenue, times each department&apos;s share, times season,
          weekday, SNAP window, promotion lift, year-over-year growth and noise. It needs no
          database and knows nothing about the economy.
        </p>
        <p>
          <strong>Stage 2, economic overlay.</strong> Monthly series from FRED and BLS become
          multipliers on sales, department margin and labor cost. Stage 2 draws no random
          numbers: Stage 1 keeps its noise draws as data, and Stage 2 re-runs the same
          derivation with them, so with neutral multipliers it returns Stage 1 unchanged. It
          reads the ETL&apos;s Postgres tables when{" "}
          <code className={code}>KNOT_SHORE_DB_URL</code> is set, otherwise a bundled fixture,
          and is skipped with <code className={code}>--no-realism</code>.
        </p>
        <p>
          <strong>Stage 3, anomaly injection.</strong> Each store-day has a 5% chance of one
          of four structural anomalies, and each one is written to{" "}
          <code className={code}>anomaly_log.csv</code>. Each date folder is written as{" "}
          <code className={code}>DD.partial</code> and renamed into place in one step, so a
          crash never leaves a folder that looks complete.
        </p>
      </section>

      <section className="space-y-4" id="determinism">
        <h2 className="text-2xl font-semibold tracking-tight">Seeding and determinism</h2>
        <p>
          Every random number comes from its own stream, keyed on four values:
        </p>
        <pre className="bg-muted p-3 rounded text-sm overflow-x-auto">
          <code>{`rng = np.random.default_rng(
    SeedSequence([global_seed, date.toordinal(), stage, store_id])
)`}</code>
        </pre>
        <p>
          <code className={code}>stage</code> is a named constant for Stage 1 noise, anomaly
          injection or the promotion schedule. SeedSequence hashes the whole key, so
          neighbouring keys give unrelated streams. That gives four properties, each with a test:
        </p>
        <ul className="list-disc list-inside space-y-1">
          <li>A date&apos;s output depends only on the seed and the date, not on what else the run generated or in what order.</li>
          <li>Seed 43 on one day shares no draws with seed 42 on the next.</li>
          <li>Adding, removing or reordering a store leaves every other store&apos;s numbers unchanged.</li>
          <li>
            The year-ago folder written by <code className={code}>run</code> is byte-identical
            to the same date written by <code className={code}>backfill</code>.
          </li>
        </ul>
        <p>
          Every file is written as UTF-8 with LF line endings on every operating system, so the
          bytes match between Windows and Linux; a test runs the writers with{" "}
          <code className={code}>os.linesep</code> set to <code className={code}>\r\n</code> and
          checks. A test repeats an <code className={code}>init</code> plus{" "}
          <code className={code}>run</code> cycle for one anchor date and compares the SHA-256 of
          every generated CSV. The guarantee assumes the same numpy and pandas versions, because numpy does not
          promise identical streams across releases. See{" "}
          <Link
            href="/about/decisions#keyed-random-streams-per-seed-date-stage-and-store"
            className="underline hover:text-foreground"
          >
            Keyed random streams per seed, date, stage and store
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="business-model">
        <h2 className="text-2xl font-semibold tracking-tight">The business model</h2>
        <ul className="list-disc list-outside pl-5 space-y-2">
          <li>
            <strong>Margin.</strong> Cost of goods is charged on the undiscounted price:{" "}
            <code className={code}>cogs = gross_sales x (1 - margin) - funding x discount</code>.
            A discount therefore cuts margin, and a 35% loss leader on Grocery sells below cost.
            Modelling assumption: suppliers fund half of a BOGO discount, because BOGO deals are
            commonly trade-funded; other promotion types are unfunded. Under that assumption a
            50% BOGO on Grocery earns about 4% instead of losing money. Chain gross margin is
            about 33%. Apart from injected anomalies, a department margin is negative only on a
            promoted loss leader.
          </li>
          <li>
            <strong>Inflation.</strong> Food-at-home CPI raises the average ticket (shelf prices
            follow CPI, pass-through 1.0) and trims volume slightly (elasticity -0.20), so dollar
            sales rise with inflation while transactions barely move. Sentiment, unemployment,
            category CPI and wages each have one stated coefficient, measured against a fixed
            January 2023 baseline.
          </li>
          <li>
            <strong>Fiscal calendar.</strong> The fiscal year is the ISO 8601 week-numbering
            year: weeks start Monday, fiscal weeks run 1 to 53, periods follow 4-4-5 with week 53
            closing period 12, and the fiscal quarter comes from the period. So 2024-12-30 is
            fiscal 2025, week 1. The supported range, 2023-01-01 to 2030-12-31, starts and ends
            mid fiscal year.
          </li>
          <li>
            <strong>Promotions</strong> are chain-wide, never cross a month end and never overlap
            within a department. Store transactions are the sum of department transactions.
            Holidays are flags only; they do not move sales.
          </li>
        </ul>
      </section>

      <section className="space-y-4" id="anomaly-injection">
        <h2 className="text-2xl font-semibold tracking-tight">Injected anomalies</h2>
        <p>The type is chosen by weight when a store-day gets one:</p>
        <ul className="list-disc list-outside pl-5 space-y-1">
          <li>
            <code className={code}>integrity_breach</code> (40%): one department&apos;s net
            sales shift by $50 to $200, so the department rows no longer add up to the store
            total.
          </li>
          <li>
            <code className={code}>missing_department</code> (30%): one department row is
            dropped and the store totals are recomputed without it.
          </li>
          <li>
            <code className={code}>margin_outlier</code> (20%): one department&apos;s cost is
            set to 5% of net sales, or to 1.05 to 1.30 times net sales.
          </li>
          <li>
            <code className={code}>duplicate_row</code> (10%): one department row is repeated
            exactly.
          </li>
        </ul>
        <p>
          All four are structural: they break how the department rows relate to each other or
          to the store total. None is injected as a store-day sales, traffic or labor anomaly,
          so the ETL&apos;s value rules have nothing labelled to find, and only its three
          department rules can be scored against this log. They still move store-day values: a
          dropped department is taken out of the store total, which lowers the day&apos;s sales
          and raises its labor share, so the value rules can fire on those days. The{" "}
          <Link href="/about/detection-quality" className="underline hover:text-foreground">
            detection-quality page
          </Link>{" "}
          shows both halves.
        </p>
      </section>

      <section className="space-y-4" id="anomaly-log-boundary">
        <h2 className="text-2xl font-semibold tracking-tight">The anomaly_log boundary</h2>
        <p>
          <code className={code}>anomaly_log.csv</code> is the answer key. In the ETL only{" "}
          <code className={code}>scripts/evaluate_detection.py</code> and{" "}
          <code className={code}>scripts/derive_thresholds.py</code> read it; the detection
          rules in <code className={code}>src/</code> read only the operational data. A detector
          that read the answer key would be looking answers up, not detecting.
        </p>
        <p>
          The boundary is a convention backed by location, not a check: anything in{" "}
          <code className={code}>scripts/</code> is tooling that runs outside the pipeline, and
          nothing in CI greps for a violation. It has one honest limit: the threshold script
          reads the log to exclude injected store-days before setting the bands, so the bands
          are fitted to the same sim data they are then scored on. See{" "}
          <Link
            href="/about/decisions#anomaly-log-boundary"
            className="underline hover:text-foreground"
          >
            Anomaly_log boundary
          </Link>
          .
        </p>
      </section>

      <section className="space-y-4" id="commands">
        <h2 className="text-2xl font-semibold tracking-tight">Commands</h2>
        <p>
          <code className={code}>python -m knot_shore &lt;command&gt;</code>, with{" "}
          <code className={code}>--seed</code> (non-negative, default 42) and{" "}
          <code className={code}>--output</code>:
        </p>
        <ul className="list-disc list-outside pl-5 space-y-1">
          <li>
            <code className={code}>init</code>: dimension files and the promotion schedule for
            the whole supported range. Keeps files that exist.
          </li>
          <li>
            <code className={code}>run --date</code>: 8 date folders, the anchor, the 6 days
            before it and the same date a year earlier, plus store reports for the anchor.
          </li>
          <li>
            <code className={code}>backfill</code>: a contiguous range; with no dates it writes
            the canonical window, 2024-01-01 to 2025-12-31.
          </li>
          <li>
            <code className={code}>reports --date</code>: re-renders store reports for a date
            that already has data.
          </li>
        </ul>
        <p>
          A date outside the supported range, or past the output folder&apos;s own calendar, is
          refused before anything is written, with exit status 2.
        </p>
      </section>

      <section className="space-y-4" id="code-organization">
        <h2 className="text-2xl font-semibold tracking-tight">Code organization</h2>
        <p>
          Source under <code className={code}>src/knot_shore/</code>:{" "}
          <code className={code}>cli.py</code> (the four commands),{" "}
          <code className={code}>seeding.py</code> (stream keys),{" "}
          <code className={code}>sales_generator.py</code> and{" "}
          <code className={code}>factors.py</code> (Stage 1),{" "}
          <code className={code}>realism.py</code> (Stage 2),{" "}
          <code className={code}>anomalies.py</code> (Stage 3),{" "}
          <code className={code}>output.py</code> (CSV writing and atomic folders),{" "}
          <code className={code}>dimensions.py</code>,{" "}
          <code className={code}>promotions.py</code>,{" "}
          <code className={code}>reports.py</code>,{" "}
          <code className={code}>date_resolver.py</code>,{" "}
          <code className={code}>observability.py</code> and{" "}
          <code className={code}>config.py</code> (stores, departments, coefficients, range).
        </p>
      </section>

      <section className="space-y-4" id="scope">
        <h2 className="text-2xl font-semibold tracking-tight">What it does not simulate</h2>
        <p>
          SKU-level data, supply chain and stockouts, customer demographics, real-time point of
          sale, online sales and promotion planning workflows are out of scope. The unit is the
          store-day-department, which is what the dashboards need. Two store-day columns, labor
          hours and active registers, would make scheduling and lane-utilization rules possible
          and are deliberately not generated.
        </p>
      </section>

      <section className="space-y-4" id="testing">
        <h2 className="text-2xl font-semibold tracking-tight">Testing</h2>
        <p>
          pytest on Python 3.12 with a 90% coverage floor in CI. The tests hold the seeding
          properties above, byte identity of two init plus run cycles, LF output under a Windows line
          separator, the output contract the ETL reads, injection rates within a tolerance, and
          that Stage 2 with neutral multipliers returns Stage 1 unchanged. Tests that need the
          database extra are skipped in CI. One of the platform&apos;s more instructive bugs
          was a seeding test that failed only in CI because a skipped test file had been doing
          another file&apos;s cleanup:{" "}
          <Link
            href="/about/lessons#the-cross-platform-seeding-test-that-wasn-t-actually-a-seeding-bug"
            className="underline hover:text-foreground"
          >
            The cross-platform seeding test that wasn&apos;t actually a seeding bug
          </Link>
          .
        </p>
      </section>
    </article>
  );
}

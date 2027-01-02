import Link from "next/link";
import { MermaidDiagram } from "@/components/about/MermaidDiagram";
import { ETL_CANONICAL_CHAIN } from "@/lib/about/platform-facts";
import { DETECTION, caughtText, falsePositiveText, floorsText, missesText, scopeText } from "@/lib/about/detection-figures";
import { formatCount } from "@/lib/formatters";

export const metadata = {
  title: "ETL: Knot Shore Portal",
  description:
    "How the ETL validates the sim output, builds the canonical files, sets its detection thresholds and measures detection.",
};

const ETL_FLOW_DIAGRAM = `
graph LR
  SE[Sim engine output<br/>daily/YYYY/MM/DD/] --> ING[sim_ingest.py<br/>parse to typed records]
  ING --> VAL[sim_validate.py<br/>data quality rules]
  VAL --> TR[sim_transform.py<br/>build frames]
  TR --> P1[store_daily_metrics]
  TR --> P2[department_daily_metrics]
  TR --> P3[dim_stores]
  P1 --> DET[detect_cli.py<br/>9 rules]
  P2 --> DET
  PR[promotions.csv] --> DET
  DET --> P4[anomaly_flags]
  LOG[anomaly_log.csv] --> EV[evaluate_detection.py]
  P4 --> EV
  EV --> DQ[detection_quality.json]
  P1 --> CAN[data/processed/canonical/]
  P2 --> CAN
  P3 --> CAN
  P4 --> CAN
  DQ --> CAN
`;

const code = "bg-muted px-1 rounded";

const BAND_RULES: Array<[string, string, string]> = [
  ["revenue_band", "daily sales / base daily revenue", "[0.749, 1.566]"],
  [
    "labor_pct_band",
    "labor cost as a share of sales, per store profile",
    "0.1106 ± 0.0085, 0.1211 ± 0.0091, 0.1260 ± 0.0108",
  ],
  [
    "avg_ticket_band",
    "average basket, per store profile",
    "$38.97 ± 7.0%, $28.71 ± 7.3%, $32.74 ± 7.5%",
  ],
  ["transactions_band", "transactions / (base revenue / profile ticket center)", "[0.761, 1.602]"],
  ["yoy_comp", "sales / sales on the same weekday 364 days earlier", "[0.876, 1.245]"],
  ["revenue_zscore_28d", "|z| of sales against the store's previous 28 days", "at least 2.43"],
  [
    "gross_margin_band",
    "each department's margin; promoted and regular rows have separate bands",
    "promoted [-0.111, 0.591], regular [0.262, 0.548]",
  ],
];

export default function EtlPage() {
  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / ETL
        </p>
        <p className="text-sm text-muted-foreground">
          <a
            href="https://github.com/Caseykelly87/economic-data-etl"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            View source on GitHub →
          </a>
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">ETL</h1>
        <p className="text-lg text-muted-foreground">
          Two Python pipelines in one repo. The grocery pipeline turns the sim output into the
          canonical files the API serves; the macro pipeline loads FRED, BLS and USDA ERS
          series into a warehouse.
        </p>
      </header>

      <section className="space-y-4" id="role">
        <h2 className="text-2xl font-semibold tracking-tight">Role in the platform</h2>
        <p>
          The grocery pipeline reads the sim engine&apos;s daily CSV tree, checks it against a
          set of data quality rules, loads the Postgres landing tables, builds store-day and department-day parquet files, runs nine
          anomaly rules and scores them against the sim&apos;s injection log. The five files in{" "}
          <code className={code}>data/processed/canonical/</code> are the frozen 2024 to 2025
          reference and what the API bundles as its fallback; the same rows are loaded into
          Postgres, where the API reads them and the dbt marts are built. The macro pipeline is separate and feeds the API&apos;s macro
          endpoints and the sim engine&apos;s optional economic overlay.
        </p>
      </section>

      <section className="space-y-4" id="canonical-flow">
        <h2 className="text-2xl font-semibold tracking-tight">The grocery pipeline</h2>
        <MermaidDiagram
          source={ETL_FLOW_DIAGRAM}
          id="etl-flow"
          title="ETL grocery pipeline, from sim CSV files to the canonical files"
        />
        <p>
          <code className={code}>src/sim_ingest.py</code> is the only module that knows the
          sim&apos;s folder layout and CSV format; it yields typed records.{" "}
          <code className={code}>src/sim_transform.py</code> turns records into frames and never
          touches a file. <code className={code}>scripts/build_canonical_fixtures.py</code> runs
          the whole chain into a hidden staging folder and moves the five files into place only
          after every step passes, so a failed run leaves the existing files untouched.
        </p>
        <p>
          The committed canonical is the sim&apos;s backfill of the {ETL_CANONICAL_CHAIN} chain (seed 42,
          2024-01-01 to 2025-12-31): 5,848 store-days, 58,421 department rows and 447 anomaly
          flags.
          Net sales are $225,516,853.87 in 2024 and $231,189,103.51 in 2025. The department
          file is 59 rows short of 8 x 10 x 731 because the sim drops a department on 88
          store-days and duplicates one on 29.
        </p>
      </section>

      <section className="space-y-4" id="validation">
        <h2 className="text-2xl font-semibold tracking-tight">Data quality checks</h2>
        <p>
          <code className={code}>src/sim_validate.py</code> runs after parsing and before
          anything is written. A failure stops the run with exit code 1 and names the rule and
          the file:
        </p>
        <ul className="list-disc list-outside pl-5 space-y-1">
          <li>each daily CSV, found by an independent search, has as many data lines as rows were loaded from it;</li>
          <li>every row&apos;s date matches its <code className={code}>daily/YYYY/MM/DD</code> folder;</li>
          <li>a store-day appears once in the store summaries;</li>
          <li>every store in dim_stores has a row on every date it trades: from its open date, and before its close date when it has one, and on no other date;</li>
          <li>the store-days in the department files equal those in the store summaries;</li>
          <li>store sales and transactions, and department transactions and units, are present and not negative.</li>
        </ul>
        <p>
          Parsing also enforces required columns, typed cells, a field count equal to the
          header&apos;s and known store ids. Two things are deliberately let through because the
          sim injects them and detection is measured on finding them: repeated department rows
          (logged as a warning) and a single missing department on a store-day.
        </p>
      </section>

      <section className="space-y-4" id="reproducibility">
        <h2 className="text-2xl font-semibold tracking-tight">Reproducible output</h2>
        <p>
          The same sim output and the same pinned dependencies give byte-identical parquet
          files; a second build of the canonical was identical for all five. Parquet embeds the
          pandas and pyarrow versions, so different versions give different bytes. A test
          re-runs detection over the committed metrics and requires the result to equal the
          committed flags, so the thresholds and the data cannot drift apart.
        </p>
      </section>

      <section className="space-y-4" id="detection">
        <h2 className="text-2xl font-semibold tracking-tight">Detection rules</h2>
        <p>
          Nine rules in <code className={code}>src/detect_rules.py</code>, thresholds in{" "}
          <code className={code}>config/detection_rules.yaml</code>. Each flag row carries the
          actual value, the band edges and a severity score. Six rules read store-day metrics:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Rule</th>
                <th className="py-2 px-4 font-medium">Statistic</th>
                <th className="py-2 pl-4 font-medium">Band fitted on 2024 to 2025</th>
              </tr>
            </thead>
            <tbody>
              {BAND_RULES.map(([rule, stat, band]) => (
                <tr key={rule} className="border-b border-border/50 align-top">
                  <td className="py-2 pr-4 font-mono text-xs">{rule}</td>
                  <td className="py-2 px-4">{stat}</td>
                  <td className="py-2 pl-4">{band}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">
          Profile bands are listed suburban-family, urban-dense, value-market. These are the
          bands derived from the {ETL_CANONICAL_CHAIN} chain&apos;s 2024 to 2025 window, the ones
          its flags and the ETL&apos;s own detection evaluation use. Bands can be revised from a date on (
          <a href="#threshold-revisions" className="underline hover:text-foreground">
            revisions
          </a>
          ), and each row is judged by the bands in force on its own business date. Every flag
          row carries the band edges it was checked against, and those are what the exceptions
          page and the store drilldowns show.
        </p>
        <p>
          The other three read the department grain and flag a store-day:{" "}
          <code className={code}>department_coverage</code> when it does not have exactly 10
          department rows or repeats a department, <code className={code}>gross_margin_band</code>{" "}
          (in the table) when any department&apos;s margin is outside its band, and{" "}
          <code className={code}>department_reconciliation</code> when department sales differ
          from the store total by more than $1. The margin rule is promotion-aware: a department
          row counts as promoted when <code className={code}>promotions.csv</code> has a
          promotion for that department running that day, and promoted rows are held to a wide
          band that admits the sim&apos;s loss leaders while regular rows are held to a tight
          one. The year-over-year rule compares with 364 days earlier, the same weekday, because
          a 365-day lag would compare a Saturday with a Friday.
        </p>
      </section>

      <section className="space-y-4" id="thresholds">
        <h2 className="text-2xl font-semibold tracking-tight">How the thresholds were set</h2>
        <p>
          One method for every band, in <code className={code}>scripts/derive_thresholds.py</code>:
          take the 5,551 store-days of the {ETL_CANONICAL_CHAIN} chain&apos;s 2024 to 2025 window
          that the sim did not inject an anomaly into (for yoy_comp, the day
          364 days earlier must be clean too), compute the rule&apos;s statistic per store-day
          and per profile, take the 0.1st and 99.9th percentiles (the 99.8th percentile of |z|
          for the z-score rule), and set the smallest band of the rule&apos;s own shape that
          holds that range, rounded outward. Where a rule has no fixed center, the lower and upper
          edges come from their own tails, so a 50% drop in sales still fires.
        </p>
        <p>
          So about 0.2% of ordinary store-days fall outside each value band by design. The
          structural rules have nothing to derive: 10 departments is what the sim always emits,
          and $1 sits below its smallest injected breach of $50. The bands carry no day-of-week
          or seasonal adjustment, and they were fitted to this sim; real retail data would need
          its own derivation.
        </p>
      </section>

      <section className="space-y-4" id="threshold-revisions">
        <h2 className="text-2xl font-semibold tracking-tight">Threshold revisions</h2>
        <p>
          The rules config (<code className={code}>revisions</code> in{" "}
          <code className={code}>config/detection_rules.yaml</code>) can change band thresholds
          from a date on. 2024 and 2025 keep the bands above, so every canonical file is
          unchanged. One revision exists, effective 2026-01-01, for three rules:
        </p>
        <ul className="list-disc list-outside pl-5 space-y-1">
          <li>
            <code className={code}>gross_margin_band</code>, regular rows: [0.259, 0.541] (was
            [0.262, 0.548]); the promotion band stays.
          </li>
          <li>
            <code className={code}>avg_ticket_band</code>: $40.35 ± 6.5%, $29.71 ± 5.3%, $33.74 ±
            6.1% (was $38.97 ± 7.0%, $28.71 ± 7.3%, $32.74 ± 7.5%).
          </li>
          <li>
            <code className={code}>labor_pct_band</code>: 0.1135 ± 0.0067, 0.1251 ± 0.0070,
            0.1302 ± 0.0081 (was 0.1106 ± 0.0085, 0.1211 ± 0.0091, 0.1260 ± 0.0108).
          </li>
        </ul>
        <p>
          Why: the sim moves prices, margins and labor cost with the real BLS series in its
          bundled economic fixture, and from January 2026 those series left the range the bands
          were fitted on. Cereals and bakery CPI rose 1.34% from December 2025 to January 2026,
          which put center-store margin just under the regular floor, so almost every clean
          store-day got a margin flag; food-at-home CPI and average hourly earnings pushed
          baskets and labor share above their bands. The new bands use the same clean-day 0.1%
          tail method on 2026-01-01 to 2026-11-30 of the {ETL_CANONICAL_CHAIN} chain&apos;s
          seed-42 output. Over those months the
          clean-day margin flags fall from 1,914 to 0, ticket from 109 to 5 and labor from 30 to
          6, and the scored rules still find every injected anomaly. Eleven months is a short
          window: on the holdout seed the ticket band fires on 0.75% of clean store-days, above
          the 0.2% the method aims at. The detection-quality report still covers only the
          frozen 2024 to 2025 window. The ETL README has the full table and the commands.
        </p>
      </section>

      <section className="space-y-4" id="evaluation">
        <h2 className="text-2xl font-semibold tracking-tight">What the evaluation measures</h2>
        <p>
          <code className={code}>scripts/evaluate_detection.py</code> compares the flags with the
          sim&apos;s <code className={code}>anomaly_log.csv</code> by store-day. Only the three
          department rules have an injected counterpart, so only they are scored. In the report
          this portal shows, for {scopeText()}, they catch {caughtText(DETECTION.training)} and
          flag {falsePositiveText(DETECTION.training)}; {missesText()}.
        </p>
        <p>
          The six value rules have nothing injected to find. Their flags are counted as
          unlabelled outliers, split by whether the store-day happened to be injected; in the
          same report {formatCount(DETECTION.unlabelledClean)} clean store-days are flagged only
          by them. Because the thresholds were derived from this
          same labelled data, the report carries{" "}
          <code className={code}>scope.thresholds_derived_from_this_data</code> and a{" "}
          <code className={code}>scope.limits</code> sentence: the scored figures are a
          regression check on this sim, not an accuracy estimate. Each rule has its own floor
          ({floorsText()}), checked on the training seed and the holdout seed, where a broken
          floor fails the build, and on the year after the last fit, where it is shown only. The{" "}
          <Link href="/about/detection-quality" className="underline hover:text-foreground">
            detection-quality page
          </Link>{" "}
          renders the report.
        </p>
        <p>
          The same script can score a second sim tree. The thresholds are fitted on seed 42 and
          scored unchanged on seed 43 (<code className={code}>--training-seed</code>,{" "}
          <code className={code}>--holdout-sim-output-root</code> and{" "}
          <code className={code}>--holdout-seed</code>), and the report carries the result in a{" "}
          <code className={code}>holdout</code> block.
          {DETECTION.holdout
            ? ` For ${scopeText()} at seed ${DETECTION.holdout.seed}, the three scored rules catch ${caughtText(DETECTION.holdout)} and flag ${falsePositiveText(DETECTION.holdout)}.`
            : ""}{" "}
          The thresholds come from seed 42&apos;s clean days, so that shows they were not fitted
          to seed 43&apos;s injected rows or clean days. It does not test other anomaly types, rates or size ranges, because the simulator draws
          those from the same configuration for every seed.
        </p>
      </section>

      <section className="space-y-4" id="macro">
        <h2 className="text-2xl font-semibold tracking-tight">The macro pipeline</h2>
        <p>
          <code className={code}>python -m src.main</code> pulls 10 FRED series, 13 BLS series
          and 8 USDA ERS food-price forecasts into raw, staging and mart layers (SQLite by
          default for a local run, Postgres through <code className={code}>DATABASE_URL</code>,
          which the hosted job sets). Each FRED
          series resumes from the latest date already loaded. Network errors and 5xx responses
          are tried up to three times with jittered backoff; 4xx responses fail at once; the
          FRED key is masked in every log line and error. Each source succeeds or fails on its
          own: what succeeded is loaded, then the run exits 1 and lists the failures. A second
          run with no upstream change loads nothing new.
        </p>
      </section>

      <section className="space-y-4" id="code-organization">
        <h2 className="text-2xl font-semibold tracking-tight">Code organization</h2>
        <p>
          Grocery: <code className={code}>sim_ingest.py</code>,{" "}
          <code className={code}>sim_validate.py</code>,{" "}
          <code className={code}>sim_transform.py</code>,{" "}
          <code className={code}>sim_cli.py</code>,{" "}
          <code className={code}>detect_rules.py</code>,{" "}
          <code className={code}>detect_cli.py</code> and{" "}
          <code className={code}>atomic_io.py</code> under <code className={code}>src/</code>;{" "}
          <code className={code}>build_canonical_fixtures.py</code>,{" "}
          <code className={code}>derive_thresholds.py</code> and{" "}
          <code className={code}>evaluate_detection.py</code> under{" "}
          <code className={code}>scripts/</code>. Macro: <code className={code}>main.py</code>,{" "}
          <code className={code}>extract.py</code>, <code className={code}>transform.py</code>,{" "}
          <code className={code}>load.py</code> and <code className={code}>marts.py</code>.
          Shared: <code className={code}>config.py</code>,{" "}
          <code className={code}>schemas.py</code>,{" "}
          <code className={code}>exceptions.py</code> and{" "}
          <code className={code}>observability.py</code> (structlog, with stdlib log records
          bridged through <code className={code}>ExtraAdder</code>).
        </p>
      </section>

      <section className="space-y-4" id="warehouse">
        <h2 className="text-2xl font-semibold tracking-tight">The dbt warehouse</h2>
        <p>
          <code className={code}>warehouse/</code> is a dbt project that runs on Postgres over
          the <code className={code}>grocery</code> landing tables the ETL&apos;s database load
          writes. Four staging views rename and type them (the department view also keeps one
          copy of each of the sim&apos;s exact duplicate rows), with a seed listing which rules
          are scored. Ten marts sit on top. Three grow by date as incremental tables: each
          store-day with its store and flag counts, each department-day, and the exception
          list. Four are the serving marts the API reads, one per summary resource (dashboard,
          stores, departments, exceptions) plus a store dimension, and they have enforced
          contracts. The rest are analysis marts: a fiscal date dimension with the
          sim&apos;s 4-4-5 calendar, department net sales and sales-weighted gross margin per
          fiscal period, and anomaly flags per rule, store and month. Seven singular
          tests state business rules, for example that department sales add up to store sales
          on every store-day except those flagged{" "}
          <code className={code}>department_reconciliation</code>, alongside the generic
          uniqueness, null and relationship tests. CI runs{" "}
          <code className={code}>dbt build</code> against a Postgres service in its own job.
        </p>
        <p>
          The API answers each summary with one statement against its serving mart when that
          mart covers the latest loaded date, and computes the same figures from the landing
          tables otherwise. The daily job builds the project after each load, under the run
          lock, and every table can be rebuilt with{" "}
          <code className={code}>dbt build --full-refresh</code>. It is separate from the macro
          pipeline, whose marts are built by <code className={code}>src/marts.py</code>.
        </p>
      </section>

      <section className="space-y-4" id="testing">
        <h2 className="text-2xl font-semibold tracking-tight">Testing</h2>
        <p>
          pytest on Python 3.12 with a 90% coverage floor in CI, plus ruff and mypy. HTTP is
          stubbed, so no test calls FRED, BLS or ERS. Most macro warehouse tests run real SQL on
          in-memory SQLite. A second set,{" "}
          <code className={code}>tests/test_load_postgres.py</code>, runs the macro load and
          mart build on a real PostgreSQL 16 server: schema creation, NULLs through psycopg2,
          the text-to-date cast in staging, upserts and in-place revisions, and rebuilding the
          marts over rows that are already there. CI starts the server as a service and sets{" "}
          <code className={code}>TEST_DATABASE_URL</code>; without it those tests skip, and
          the database name must end in <code className={code}>_test</code> or start with{" "}
          <code className={code}>test_</code> because they drop the warehouse schemas. The
          grocery pipeline also writes the Postgres landing tables (a frozen-window load, date
          ranges and the daily run of every missing date), and{" "}
          <code className={code}>tests/test_grocery_load_postgres.py</code> and{" "}
          <code className={code}>tests/test_migrations_postgres.py</code> run that load and the
          schema migrations on the same PostgreSQL 16 service. Grocery tests cover each data quality rule, each detection rule&apos;s
          edges, the promotion join, the atomic publish and the check that fresh detection
          equals the committed flags. The dbt project described above has its own CI job.
        </p>
      </section>

      <section className="space-y-4" id="detection-roadmap">
        <h2 className="text-2xl font-semibold tracking-tight">Detection: what would come next</h2>
        <ul className="list-disc list-outside pl-5 space-y-1">
          <li>Injected store-day value anomalies in the sim, so the six value rules could be scored at all.</li>
          <li>Seasonal and day-of-week baselines, so the value bands could tighten.</li>
          <li>A holdout whose sim configuration differs from the training one (other anomaly mix, rates and size ranges), since seeds alone share it.</li>
        </ul>
      </section>
    </article>
  );
}

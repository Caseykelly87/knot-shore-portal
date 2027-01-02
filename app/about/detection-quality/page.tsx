import Link from "next/link";
import { fetchDetectionQualityPage } from "@/lib/detection-quality-data";
import { countWord, formatCount, formatIsoDate, formatPercent } from "@/lib/formatters";
import { perThousandText } from "@/lib/about/detection-figures";
import type { PageFreshness } from "@/lib/data-source-state";
import { ruleLabel } from "@/lib/rule-catalog";
import { DataFreshness } from "@/components/DataFreshness";
import { API_BUNDLED_CHAIN } from "@/lib/about/platform-facts";
import type {
  DetectionQuality,
  DetectionQualityFloorCheck,
  DetectionQualityScoredRule,
  DetectionQualityUnscoredRule,
} from "@/lib/types";

// Rendered again at least hourly from the cached API results (no API
// call), like the data pages.
export const revalidate = 3600;

// A render that wakes the API may wait up to PAGE_UPSTREAM_BUDGET_MS
// (lib/api-mode.ts) for it. Next needs a literal here, so the 30 seconds
// is checked against the budget in tests/app/data-pages-max-duration.test.ts.
export const maxDuration = 30;

export const metadata = {
  title: "Detection quality | Knot Shore Portal",
  description:
    "What the detection layer is measured on, what it is not, each rule's floor, and how the rules hold on a holdout seed and on the year after their last fit.",
};

// Cached like the data pages: the report is read under the shared data
// tag, so the revalidate route refreshes it with them.

export default async function DetectionQualityPage() {
  const { report: data, freshness } = await fetchDetectionQualityPage();

  const kinds = data.scope.injected_anomaly_types;
  const scored = Object.entries(data.scored_rules);
  const unscored = Object.entries(data.unscored_rules);
  const sortedTypes = Object.entries(data.by_anomaly_type).sort(([a], [b]) =>
    a.localeCompare(b),
  );

  return (
    <article className="mx-auto max-w-4xl px-6 py-8 space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/about" className="hover:text-foreground transition-colors">
            About
          </Link>{" "}
          / Detection quality
        </p>
        <p className="text-sm text-muted-foreground">
          <a
            href="https://github.com/Caseykelly87/economic-data-etl/blob/main/scripts/evaluate_detection.py"
            target="_blank"
            rel="noreferrer"
            className="underline hover:text-foreground transition-colors"
          >
            View source on GitHub →
          </a>
        </p>
        <h1 className="font-display text-4xl tracking-tight text-brand-deep-navy">
          Detection quality
        </h1>
        <p className="text-lg text-muted-foreground">
          Which detection rules can be checked against the sim engine&apos;s
          log of injected anomalies, how those rules do, and what the
          other rules flag when there is nothing injected for them to find.
        </p>
        <DataFreshness freshness={freshness} page="/about/detection-quality" />
      </header>

      <EvaluationWindow window={data.scope.window ?? null} freshness={freshness} />

      {data.scope.limits && (
        <section
          className="rounded-lg border border-amber-500/60 bg-amber-500/10 p-5"
          data-testid="limits"
        >
          <p className="text-xs uppercase tracking-wider font-semibold text-amber-800 dark:text-amber-400">
            What these numbers are
          </p>
          <p className="mt-2">{data.scope.limits}</p>
        </section>
      )}

      <section className="space-y-4" id="scored">
        <h2 className="text-2xl font-semibold tracking-tight">Rules scored against injected anomalies</h2>
        <p>
          The sim injects {countWord(kinds.length)} kinds of anomaly ({kinds.join(", ")}) and
          logs each one. Only {scored.length} rules have an injected counterpart, so only they
          can be scored. Each is judged on the anomaly types it targets; &quot;other
          injected&quot; counts store-days of another injected type it also flagged, which are
          neither hits nor false positives. Matching is by store-day.
        </p>
        <ScoredRulesTable entries={scored} />
        <p className="text-sm text-muted-foreground" data-testid="scored-summary">
          Together these rules caught {formatCount(data.global.matched_pairs)} of{" "}
          {formatCount(data.global.injected_pairs)} injected store-days and flagged{" "}
          {formatCount(data.false_positives)} of {formatCount(data.negative_universe)} clean
          store-days.
        </p>
        <AnomalyTypeTable entries={sortedTypes} />
      </section>

      <VerdictBanner data={data} />

      <section className="space-y-4" id="unscored">
        <h2 className="text-2xl font-semibold tracking-tight">Rules with nothing to score against</h2>
        <p>
          The sim injects no store-day value anomalies, so the {unscored.length} value rules
          below have no true positives to find and get no recall or precision. Their flags are
          unlabelled outliers: store-days in the tails of the ordinary distribution, counted by
          whether the store-day happened to carry an injected anomaly of some other kind. Such
          an anomaly can move these values: a dropped department is taken out of the store
          total, which lowers the day&apos;s sales and raises its labor share, so many labor
          flags fall on injected store-days.
        </p>
        <UnscoredRulesTable entries={unscored} />
        <p className="text-sm text-muted-foreground" data-testid="unlabelled-summary">
          {formatCount(data.unlabelled_outlier_store_days)} clean store-days are flagged only by
          these rules. Across all {scored.length + unscored.length} rules there are{" "}
          {formatCount(data.total_flags)} flags over {formatCount(data.total_metric_rows)}{" "}
          store-days.
        </p>
      </section>

      <HoldoutSection data={data} />

      <TimeHoldoutSection data={data} />

      <FloorsSection data={data} />

      <section className="space-y-4" id="boundary">
        <h2 className="text-2xl font-semibold tracking-tight">How the numbers are produced</h2>
        <p>
          Two scripts in the ETL repo read{" "}
          <code className="bg-muted px-1 rounded">anomaly_log.csv</code>, the sim engine&apos;s
          record of every injected anomaly.{" "}
          <code className="bg-muted px-1 rounded">scripts/derive_thresholds.py</code> uses it to
          leave injected store-days out of the data the bands are fitted to, and{" "}
          <code className="bg-muted px-1 rounded">scripts/evaluate_detection.py</code> uses it to
          score the flags against the injected anomalies. The detection rules in{" "}
          <code className="bg-muted px-1 rounded">src/detect_rules.py</code> read only the
          operational data, the same store-day and department-day files the API serves. The
          boundary is a convention, not a check: the script sits in{" "}
          <code className="bg-muted px-1 rounded">scripts/</code> rather than{" "}
          <code className="bg-muted px-1 rounded">src/</code> so that crossing it is visible. See
          the{" "}
          <Link
            href="/about/sim-engine#anomaly-log-boundary"
            className="underline hover:text-foreground"
          >
            sim-engine page
          </Link>
          .
        </p>
        {data.scope.thresholds_derived_from_this_data && (
          <p data-testid="thresholds-note">
            The band thresholds were derived from this same sim data, from the store-days with
            no injected anomaly. That is why the scored figures are a regression check on this
            sim and say nothing about accuracy on real retail data.
          </p>
        )}
        <p>
          The floors are checked on the training seed and the holdout seed, and a floor broken
          on either fails the ETL&apos;s build. They are also checked on the year after the last
          fit, where a broken floor is shown and does not fail the build, because that year is
          where drift is expected to show.
        </p>
        <p>
          The page renders <code className="bg-muted px-1 rounded">detection_quality.json</code>,
          written by the ETL&apos;s{" "}
          <code className="bg-muted px-1 rounded">scripts/build_canonical_fixtures.py</code> and
          served by the API at{" "}
          <code className="bg-muted px-1 rounded">/insights/detection-quality</code> together
          with the verdict the API reads from the report&apos;s floor checks.
        </p>
      </section>
    </article>
  );
}

function VerdictBanner({ data }: { data: DetectionQuality }) {
  const { contract } = data;
  const passes = contract.passes;
  const containerClasses = passes
    ? "border-emerald-500/50 bg-emerald-500/10"
    : "border-amber-500/60 bg-amber-500/10";
  const labelClasses = passes
    ? "text-emerald-800 dark:text-emerald-400"
    : "text-amber-800 dark:text-amber-400";
  const blocking = contract.blocking_data_sets.map(dataSetLabel).join(" and ");
  return (
    <section
      id="contract"
      className={`rounded-lg border-2 p-6 grid gap-4 sm:grid-cols-[auto_1fr] ${containerClasses}`}
      data-testid="verdict-banner"
      data-passes={passes ? "true" : "false"}
    >
      <div className="space-y-1">
        <p className={`text-xs uppercase tracking-wider font-semibold ${labelClasses}`}>
          Per-rule floors
        </p>
        <p className="text-3xl font-display font-semibold">{passes ? "Hold" : "Broken"}</p>
      </div>
      <div className="space-y-2 text-sm" data-testid="verdict-scope">
        <p>
          <span className="font-medium">Covers:</span> every rule, on the {blocking}.
        </p>
        <p>
          <span className="font-medium">Requires:</span> each rule meets its own floor,
          listed{" "}
          <a href="#floors" className="underline hover:text-foreground">
            below
          </a>{" "}
          (reasoning in the{" "}
          <Link
            href="/about/decisions#detection-contract-thresholds"
            className="underline hover:text-foreground"
          >
            detection-contract-thresholds decision
          </Link>
          ).
        </p>
        <p className="text-muted-foreground">{contract.description}</p>
        {!passes && contract.reasons.length > 0 && (
          <ul className="space-y-1" data-testid="verdict-reasons">
            {contract.reasons.map((reason) => (
              <li key={reason} className="text-foreground">
                {reason}
              </li>
            ))}
          </ul>
        )}
        {contract.shown_only_failures.length > 0 && (
          <p data-testid="verdict-shown-only">
            On the year after the last fit,{" "}
            {countWord(contract.shown_only_failures.length)}{" "}
            {contract.shown_only_failures.length === 1 ? "check breaks" : "checks break"}; that
            year is shown and does not fail the build (see{" "}
            <a href="#time-holdout" className="underline hover:text-foreground">
              the finding below
            </a>
            ).
          </p>
        )}
      </div>
    </section>
  );
}

/** "the training seed", "the holdout seed", "the year after the last fit". */
function dataSetLabel(name: string): string {
  if (name === "training") return "training seed";
  if (name === "holdout") return "holdout seed";
  if (name === "time_holdout") return "year after the last fit";
  return name.replace(/_/g, " ");
}

const TH = "py-2 px-4 font-medium text-right";

function ScoredRulesTable({ entries }: { entries: Array<[string, DetectionQualityScoredRule]> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="scored-table">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Rule</th>
            <th className="py-2 px-4 font-medium">Targets</th>
            <th className={TH}>Caught / injected</th>
            <th className={TH}>Recall</th>
            <th className={TH}>False positives</th>
            <th className="py-2 pl-4 font-medium text-right">Other injected</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([rule, r]) => (
            <tr key={rule} className="border-b border-border/50">
              <td className="py-2 pr-4" title={rule}>{ruleLabel(rule)}</td>
              <td className="py-2 px-4 font-mono text-xs">{r.target_anomaly_types.join(", ")}</td>
              <td className="py-2 px-4 text-right tabular-nums">
                {formatCount(r.true_positives)} / {formatCount(r.target_store_days)}
              </td>
              <td className="py-2 px-4 text-right tabular-nums">{formatPercent(r.recall)}</td>
              <td className="py-2 px-4 text-right tabular-nums">{formatCount(r.false_positives)}</td>
              <td className="py-2 pl-4 text-right tabular-nums">
                {formatCount(r.other_injected_store_days)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UnscoredRulesTable({
  entries,
}: {
  entries: Array<[string, DetectionQualityUnscoredRule]>;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="unscored-table">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Rule</th>
            <th className={TH}>Store-days flagged</th>
            <th className={TH}>On clean store-days</th>
            <th className="py-2 pl-4 font-medium text-right">On injected store-days</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([rule, r]) => (
            <tr key={rule} className="border-b border-border/50">
              <td className="py-2 pr-4" title={rule}>{ruleLabel(rule)}</td>
              <td className="py-2 px-4 text-right tabular-nums">{formatCount(r.flagged_store_days)}</td>
              <td className="py-2 px-4 text-right tabular-nums">{formatCount(r.on_clean_store_days)}</td>
              <td className="py-2 pl-4 text-right tabular-nums">
                {formatCount(r.on_injected_store_days)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AnomalyTypeTable({
  entries,
}: {
  entries: Array<[string, DetectionQuality["by_anomaly_type"][string]]>;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="by-type-table">
        <caption className="text-left text-xs text-muted-foreground pb-2">
          The same scored rules, by injected anomaly type.
        </caption>
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Injected type</th>
            <th className={TH}>Injected</th>
            <th className={TH}>Caught</th>
            <th className="py-2 pl-4 font-medium text-right">Recall</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([type, stats]) => (
            <tr key={type} className="border-b border-border/50">
              <td className="py-2 pr-4 font-mono">{type}</td>
              <td className="py-2 px-4 text-right tabular-nums">{formatCount(stats.injected)}</td>
              <td className="py-2 px-4 text-right tabular-nums">{formatCount(stats.matched)}</td>
              <td className="py-2 pl-4 text-right tabular-nums">{formatPercent(stats.recall)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const GROUP_TH = "py-2 px-4 font-medium text-right border-l border-border/50";

function seedLabel(seed: number | null | undefined): string {
  return seed === null || seed === undefined ? "" : ` (${seed})`;
}

function pairs(matched: number, injected: number): string {
  return `${formatCount(matched)} / ${formatCount(injected)}`;
}

function HoldoutSection({ data }: { data: DetectionQuality }) {
  const holdout = data.holdout;
  if (!holdout) {
    return (
      <section className="space-y-4" id="holdout">
        <h2 className="text-2xl font-semibold tracking-tight">Holdout seed</h2>
        <p data-testid="holdout-absent">
          No holdout was reported for this build, so only the training results above are shown.
        </p>
      </section>
    );
  }

  const trainingSeed = data.scope.training_seed;
  const scored = Object.entries(data.scored_rules);
  const unscored = Object.entries(data.unscored_rules);
  const span = data.scope.window ?? holdout.window;

  return (
    <section className="space-y-4" id="holdout" data-testid="holdout">
      <h2 className="text-2xl font-semibold tracking-tight">The same thresholds on a holdout seed</h2>
      {holdout.thresholds_refit ? (
        <p data-testid="holdout-basis">
          The report says the thresholds were refit on the holdout seed
          {seedLabel(holdout.seed)}, so these figures are not an out-of-sample check.
        </p>
      ) : (
        <p data-testid="holdout-basis">
          The thresholds were fitted on the training seed{seedLabel(trainingSeed)} and scored
          unchanged on the holdout seed{seedLabel(holdout.seed)}. Both seeds cover{" "}
          {span.start} to {span.end}. The two seeds inject different anomalies on different
          dates, stores and departments, and have their own clean days.
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="holdout-summary-table">
          <caption className="text-left text-xs text-muted-foreground pb-2">
            The {countWord(scored.length)} scored rules together, on each seed.
          </caption>
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Measure</th>
              <th className={TH}>Training{seedLabel(trainingSeed)}</th>
              <th className={GROUP_TH}>Holdout{seedLabel(holdout.seed)}</th>
            </tr>
          </thead>
          <tbody>
            <SummaryRow
              label="Injected store-days caught"
              training={pairs(data.global.matched_pairs, data.global.injected_pairs)}
              holdout={pairs(holdout.global.matched_pairs, holdout.global.injected_pairs)}
            />
            <SummaryRow
              label="Recall on those store-days"
              training={formatPercent(data.global.recall)}
              holdout={formatPercent(holdout.global.recall)}
            />
            <SummaryRow
              label="Clean store-days flagged"
              training={pairs(data.false_positives, data.negative_universe)}
              holdout={pairs(holdout.false_positives, holdout.negative_universe)}
            />
            <SummaryRow
              label="False-positive rate"
              training={formatPercent(data.false_positive_rate)}
              holdout={formatPercent(holdout.false_positive_rate)}
            />
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="holdout-scored-table">
          <caption className="text-left text-xs text-muted-foreground pb-2">
            Each scored rule: injected store-days caught, and false positives.
          </caption>
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Rule</th>
              <th className={TH}>Training caught / injected</th>
              <th className={TH}>Training false positives</th>
              <th className={GROUP_TH}>Holdout caught / injected</th>
              <th className={TH}>Holdout false positives</th>
            </tr>
          </thead>
          <tbody>
            {scored.map(([rule, training]) => {
              const held = holdout.scored_rules[rule];
              return (
                <tr key={rule} className="border-b border-border/50">
                  <td className="py-2 pr-4" title={rule}>{ruleLabel(rule)}</td>
                  <td className="py-2 px-4 text-right tabular-nums">
                    {pairs(training.true_positives, training.target_store_days)}
                  </td>
                  <td className="py-2 px-4 text-right tabular-nums">
                    {formatCount(training.false_positives)}
                  </td>
                  <td className="py-2 px-4 text-right tabular-nums border-l border-border/50">
                    {held ? pairs(held.true_positives, held.target_store_days) : "n/a"}
                  </td>
                  <td className="py-2 px-4 text-right tabular-nums">
                    {held ? formatCount(held.false_positives) : "n/a"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="holdout-unscored-table">
          <caption className="text-left text-xs text-muted-foreground pb-2">
            The rules with nothing injected to score against: store-days flagged, and how many of
            those were clean. Counts only, no recall.
          </caption>
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Rule</th>
              <th className={TH}>Training flagged / on clean</th>
              <th className={GROUP_TH}>Holdout flagged / on clean</th>
            </tr>
          </thead>
          <tbody>
            {unscored.map(([rule, training]) => {
              const held = holdout.unscored_rules[rule];
              return (
                <tr key={rule} className="border-b border-border/50">
                  <td className="py-2 pr-4" title={rule}>{ruleLabel(rule)}</td>
                  <td className="py-2 px-4 text-right tabular-nums">
                    {formatCount(training.flagged_store_days)} / {formatCount(training.on_clean_store_days)}
                  </td>
                  <td className="py-2 px-4 text-right tabular-nums border-l border-border/50">
                    {held
                      ? `${formatCount(held.flagged_store_days)} / ${formatCount(held.on_clean_store_days)}`
                      : "n/a"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted-foreground" data-testid="holdout-unlabelled">
        Clean store-days flagged only by the unscored rules: {formatCount(data.unlabelled_outlier_store_days)}{" "}
        on the training seed, {formatCount(holdout.unlabelled_outlier_store_days)} on the holdout
        seed.
      </p>

      <div
        className="rounded-lg border border-border bg-card p-5 space-y-2 text-sm"
        data-testid="holdout-reading"
      >
        <p>
          <span className="font-medium">What the holdout shows.</span> The thresholds were fitted
          on the clean days of the training seed. They were not fitted to the holdout seed&apos;s
          injected rows or to its clean days. A second seed with different injected rows and
          different clean days is scored on the same thresholds, so the training results are not
          just a fit to that one draw.
        </p>
        <p>
          <span className="font-medium">What it does not show.</span> It says nothing about
          other kinds of anomaly, other injection rates or other size ranges, because the
          simulator draws those from the same configuration for every seed. It is still the sim,
          not real retail data. The floors are checked on both seeds, and a floor broken on
          either fails the build.
        </p>
      </div>
    </section>
  );
}

function SummaryRow({
  label,
  training,
  holdout,
}: {
  label: string;
  training: string;
  holdout: string;
}) {
  return (
    <tr className="border-b border-border/50">
      <td className="py-2 pr-4">{label}</td>
      <td className="py-2 px-4 text-right tabular-nums">{training}</td>
      <td className="py-2 px-4 text-right tabular-nums border-l border-border/50">{holdout}</td>
    </tr>
  );
}

/**
 * The report evaluates the bundled chain's frozen window and the daily
 * pipeline does not refresh it, while the other pages grow with the
 * data. Say so, with the dates.
 */
function EvaluationWindow({
  window,
  freshness,
}: {
  window: { start: string; end: string } | null;
  freshness: PageFreshness;
}) {
  const span = window
    ? `the ${API_BUNDLED_CHAIN} chain over its fixed window, ${formatIsoDate(window.start)} to ${formatIsoDate(window.end)}`
    : `the ${API_BUNDLED_CHAIN} chain over its fixed window`;
  const runsPast =
    window !== null && freshness.dataThrough !== null && freshness.dataThrough > window.end;
  return (
    <p
      className="text-sm text-muted-foreground"
      data-testid="evaluation-window"
      data-source={freshness.source}
      data-through={freshness.dataThrough ?? ""}
    >
      This evaluation covers {span}. It is not refreshed by the daily pipeline.
      {runsPast
        ? ` Sales and flags on the other pages run through ${formatIsoDate(freshness.dataThrough!)}, so they include dates this evaluation does not cover.`
        : ""}
    </p>
  );
}

const CHECK_LABELS: Record<string, string> = {
  recall: "Recall",
  false_positive_rate: "False-positive rate",
  clean_flags_per_1000: "Clean-day flags per 1,000",
};

function checkValue(name: string, value: number | null): string {
  if (value === null) return "n/a";
  if (name === "clean_flags_per_1000") return perThousandText(value);
  return formatPercent(value);
}

function checkLimit(name: string, check: DetectionQualityFloorCheck): string {
  const limit = check.at_least ?? check.at_most;
  if (limit === null || limit === undefined) return "";
  const shown = name === "clean_flags_per_1000" ? `${limit}` : formatPercent(limit);
  return check.at_least !== null && check.at_least !== undefined
    ? `at least ${shown}`
    : `at most ${shown}`;
}

function CheckCell({ name, check }: { name: string; check: DetectionQualityFloorCheck | undefined }) {
  if (!check) return <td className="py-2 px-4 text-right tabular-nums">n/a</td>;
  return (
    <td
      className="py-2 px-4 text-right tabular-nums"
      data-passes={check.passes ? "true" : "false"}
    >
      {checkValue(name, check.value)}{" "}
      <span className={check.passes ? "text-muted-foreground" : "font-semibold text-amber-800 dark:text-amber-400"}>
        {check.passes ? "holds" : "breaks"}
      </span>
    </td>
  );
}

/** Each rule's floor and its checks on every data set the report holds. */
function FloorsSection({ data }: { data: DetectionQuality }) {
  const sets = Object.keys(data.floor_checks);
  const first = data.floor_checks[sets[0]];
  const rows = Object.entries(first?.rules ?? {}).flatMap(([rule, checks]) =>
    Object.entries(checks).map(([name, check]) => ({ rule, name, limit: checkLimit(name, check) })),
  );
  return (
    <section className="space-y-4" id="floors">
      <h2 className="text-2xl font-semibold tracking-tight">Each rule&apos;s floor</h2>
      <p>
        Each scored rule has a recall floor and a false-positive ceiling, and each value rule a
        ceiling on the clean store-days it flags per 1,000. The value rules&apos; bands aim at
        about 2 per 1,000, so the ceiling catches a broken or drifted rule, not ordinary noise.
        A scored rule with nothing of its type injected in a data set has no recall to check.
        A floor broken on the {data.floors.blocking_data_sets.map(dataSetLabel).join(" or ")}{" "}
        fails the ETL&apos;s build; the year after the last fit is checked and shown only.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="floors-table">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Rule</th>
              <th className="py-2 px-4 font-medium">Check</th>
              <th className="py-2 px-4 font-medium">Floor</th>
              {sets.map((set) => (
                <th key={set} className={TH}>
                  {dataSetLabel(set).replace(/^./, (c) => c.toUpperCase())}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ rule, name, limit }) => (
              <tr key={`${rule}-${name}`} className="border-b border-border/50">
                <td className="py-2 pr-4" title={rule}>{ruleLabel(rule)}</td>
                <td className="py-2 px-4">{CHECK_LABELS[name] ?? name}</td>
                <td className="py-2 px-4">{limit}</td>
                {sets.map((set) => (
                  <CheckCell key={set} name={name} check={data.floor_checks[set]?.rules[rule]?.[name]} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * The same rules on the training seed's dates after the last fitted date,
 * and any rule that drifted past its ceiling there, stated as a finding.
 */
function TimeHoldoutSection({ data }: { data: DetectionQuality }) {
  const later = data.time_holdout;
  if (!later) {
    return (
      <section className="space-y-4" id="time-holdout">
        <h2 className="text-2xl font-semibold tracking-tight">The year after the last fit</h2>
        <p data-testid="time-holdout-absent">
          No time-based holdout was reported for this build.
        </p>
      </section>
    );
  }
  const drift = Object.entries(data.floor_checks.time_holdout?.rules ?? {}).flatMap(
    ([rule, checks]) => {
      const check = checks.clean_flags_per_1000;
      return check && !check.passes && check.value !== null ? [{ rule, check }] : [];
    },
  );
  const labor = drift.find((d) => d.rule === "labor_pct_band");
  const others = drift.filter((d) => d.rule !== "labor_pct_band");
  return (
    <section className="space-y-4" id="time-holdout" data-testid="time-holdout">
      <h2 className="text-2xl font-semibold tracking-tight">The same rules on the year after the last fit</h2>
      <p data-testid="time-holdout-basis">
        The bands were last fitted on data through {formatIsoDate(later.fitted_through)}. The sim
        generated {formatIsoDate(later.window.start)} to {formatIsoDate(later.window.end)} with
        the training seed{seedLabel(later.seed)}, and the same rules, not refitted, caught{" "}
        {pairs(later.global.matched_pairs, later.global.injected_pairs)} injected store-days and
        flagged {pairs(later.false_positives, later.negative_universe)} clean store-days with the
        scored rules. These dates were generated ahead of the calendar, so they test the rules
        against the sim&apos;s own drift over time, not against real behaviour.
      </p>
      {labor && (
        <div
          className="rounded-lg border border-amber-500/60 bg-amber-500/10 p-5 space-y-2 text-sm"
          data-testid="labor-finding"
        >
          <p className="text-xs uppercase tracking-wider font-semibold text-amber-800 dark:text-amber-400">
            Finding
          </p>
          <p>
            <span className="font-medium">What it showed.</span> In that year the labor cost
            band flagged {perThousandText(labor.check.value!)} clean store-days per 1,000, above
            its ceiling of {labor.check.at_most} and several times what the band aims at.
            {data.contract.shown_only_failures.length === 1 ? " Every other rule held its floor." : ""}
          </p>
          <p>
            <span className="font-medium">Why.</span> The sim raises labor cost 1.5% every
            January, so each store&apos;s labor share steps up at the start of the year. The band
            was fitted on data through {formatIsoDate(later.fitted_through)} and does not include
            the next January&apos;s step, so ordinary days in the new year sit above it.
          </p>
          <p>
            <span className="font-medium">What is done about it.</span> The rule is left unrefit
            on purpose. Refitting it on the sim&apos;s future would use up this holdout, so the
            live band is refit once real data from the new year exists. Until then, labor flags
            on the live site are expected to rise from January.
          </p>
        </div>
      )}
      {others.length > 0 && (
        <p data-testid="time-holdout-other-drift">
          Also above their ceiling in that year:{" "}
          {others
            .map((d) => `${ruleLabel(d.rule)} (${perThousandText(d.check.value!)} per 1,000)`)
            .join(", ")}
          .
        </p>
      )}
      {drift.length === 0 && (
        <p data-testid="time-holdout-no-drift">Every rule held its floor in that year.</p>
      )}
    </section>
  );
}

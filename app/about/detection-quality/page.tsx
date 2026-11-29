import Link from "next/link";
import { fetchDetectionQuality } from "@/lib/detection-quality-data";
import { formatCount, formatPercent } from "@/lib/formatters";
import { ruleLabel } from "@/lib/rule-catalog";
import type {
  DetectionQuality,
  DetectionQualityScoredRule,
  DetectionQualityUnscoredRule,
} from "@/lib/types";

export const metadata = {
  title: "Detection quality — Knot Shore Portal",
  description:
    "What the detection layer is measured on, what it is not, and the regression floor for the rules that can be scored against the sim engine's injected anomalies.",
};

// Rendered on every request so the verdict reflects the latest
// detection_quality.json the API is serving (live or bundled).
export const dynamic = "force-dynamic";

export default async function DetectionQualityPage() {
  const data = await fetchDetectionQuality();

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
      </header>

      {data.scope.limits && (
        <section
          className="rounded-lg border border-amber-500/60 bg-amber-500/10 p-5"
          data-testid="limits"
        >
          <p className="text-xs uppercase tracking-wider font-semibold text-amber-700 dark:text-amber-400">
            What these numbers are
          </p>
          <p className="mt-2">{data.scope.limits}</p>
        </section>
      )}

      <section className="space-y-4" id="scored">
        <h2 className="text-2xl font-semibold tracking-tight">Rules scored against injected anomalies</h2>
        <p>
          The sim injects four kinds of anomaly ({data.scope.injected_anomaly_types.join(", ")})
          and logs each one. Only {scored.length} rules have an injected counterpart, so only
          they can be scored. Each is judged on the anomaly types it targets; &quot;other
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
          whether the store-day happened to carry an injected anomaly of some other kind.
        </p>
        <UnscoredRulesTable entries={unscored} />
        <p className="text-sm text-muted-foreground" data-testid="unlabelled-summary">
          {formatCount(data.unlabelled_outlier_store_days)} clean store-days are flagged only by
          these rules. Across all {scored.length + unscored.length} rules there are{" "}
          {formatCount(data.total_flags)} flags over {formatCount(data.total_metric_rows)}{" "}
          store-days.
        </p>
      </section>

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
          The page renders <code className="bg-muted px-1 rounded">detection_quality.json</code>,
          written by the ETL&apos;s{" "}
          <code className="bg-muted px-1 rounded">scripts/build_canonical_fixtures.py</code> and
          served by the API at{" "}
          <code className="bg-muted px-1 rounded">/insights/detection-quality</code> together
          with the regression-floor verdict the API computes from it.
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
    ? "text-emerald-700 dark:text-emerald-400"
    : "text-amber-700 dark:text-amber-400";
  return (
    <section
      id="contract"
      className={`rounded-lg border-2 p-6 grid gap-4 sm:grid-cols-[auto_1fr] ${containerClasses}`}
      data-testid="verdict-banner"
      data-passes={passes ? "true" : "false"}
    >
      <div className="space-y-1">
        <p className={`text-xs uppercase tracking-wider font-semibold ${labelClasses}`}>
          Regression floor
        </p>
        <p className="text-3xl font-display font-semibold">{passes ? "Holds" : "Broken"}</p>
      </div>
      <div className="space-y-2 text-sm" data-testid="verdict-scope">
        <p>
          <span className="font-medium">Covers:</span>{" "}
          {contract.rule_ids.map(ruleLabel).join(", ")} only.
        </p>
        <p>
          <span className="font-medium">Requires:</span> recall at least{" "}
          {contract.global_recall_threshold} and false-positive rate at most{" "}
          {contract.fpr_threshold} over those rules (reasoning in the{" "}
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
      </div>
    </section>
  );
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

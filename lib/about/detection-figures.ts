/**
 * The detection figures the about pages quote, read from the one
 * detection report the portal holds: fixtures/insights-detection-quality.json,
 * the API's report for its bundled chain over the frozen window. Every
 * sentence that quotes a figure names that chain and window (scopeText),
 * and no page writes a figure into its copy (tests/app/copy-facts.test.ts),
 * so the pages cannot drift from each other or from the detection-quality
 * page, which renders the same file.
 *
 * The ETL's committed canonical holds the other chain (ETL_CANONICAL_CHAIN)
 * and its own report; the portal quotes none of its figures.
 */

import reportJson from "@/fixtures/insights-detection-quality.json";
import { formatCount, formatIsoDate } from "@/lib/formatters";
import type { DetectionQuality } from "@/lib/types";
import { API_BUNDLED_CHAIN } from "@/lib/about/platform-facts";

const report = reportJson as unknown as DetectionQuality;

interface Scored {
  caught: number;
  injected: number;
  falsePositives: number;
  clean: number;
}

export interface DetectionFigures {
  chain: string;
  window: { start: string; end: string };
  trainingSeed: number | null;
  training: Scored;
  /** Injected store-days the scored rules missed, per anomaly type. */
  misses: Array<{ type: string; missed: number; injected: number }>;
  /** Clean store-days flagged only by the unscored rules. */
  unlabelledClean: number;
  holdout: (Scored & { seed: number }) | null;
  /** The training seed's dates after the last fitted date, thresholds not refit. */
  timeHoldout: (Scored & {
    seed: number;
    fittedThrough: string;
    window: { start: string; end: string };
  }) | null;
  /** Unscored rules above their clean-day ceiling on the time-based holdout. */
  drift: Array<{ rule: string; perThousand: number; ceiling: number }>;
  floors: {
    /** Lowest recall floor among the scored rules, and the highest. */
    minRecall: { lowest: number; highest: number };
    maxFalsePositiveRate: number;
    cleanFlagsPer1000: number;
  };
}

export function detectionFigures(r: DetectionQuality): DetectionFigures {
  const window = r.scope.window;
  if (!window) throw new Error("the detection report has no window");
  return {
    chain: API_BUNDLED_CHAIN,
    window: { start: window.start, end: window.end },
    trainingSeed: r.scope.training_seed ?? null,
    training: {
      caught: r.global.matched_pairs,
      injected: r.global.injected_pairs,
      falsePositives: r.false_positives,
      clean: r.negative_universe,
    },
    misses: Object.entries(r.by_anomaly_type)
      .filter(([, t]) => t.matched < t.injected)
      .map(([type, t]) => ({ type, missed: t.injected - t.matched, injected: t.injected }))
      .sort((a, b) => a.type.localeCompare(b.type)),
    unlabelledClean: r.unlabelled_outlier_store_days,
    holdout: r.holdout
      ? {
          seed: r.holdout.seed,
          caught: r.holdout.global.matched_pairs,
          injected: r.holdout.global.injected_pairs,
          falsePositives: r.holdout.false_positives,
          clean: r.holdout.negative_universe,
        }
      : null,
    timeHoldout: r.time_holdout
      ? {
          seed: r.time_holdout.seed,
          fittedThrough: r.time_holdout.fitted_through,
          window: { start: r.time_holdout.window.start, end: r.time_holdout.window.end },
          caught: r.time_holdout.global.matched_pairs,
          injected: r.time_holdout.global.injected_pairs,
          falsePositives: r.time_holdout.false_positives,
          clean: r.time_holdout.negative_universe,
        }
      : null,
    drift: Object.entries(r.floor_checks.time_holdout?.rules ?? {})
      .flatMap(([rule, checks]) => {
        const check = checks.clean_flags_per_1000;
        return check && !check.passes && check.value !== null && check.at_most != null
          ? [{ rule, perThousand: check.value, ceiling: check.at_most }]
          : [];
      })
      .sort((a, b) => a.rule.localeCompare(b.rule)),
    floors: {
      minRecall: {
        lowest: Math.min(...Object.values(r.floors.scored_rules).map((f) => f.min_recall)),
        highest: Math.max(...Object.values(r.floors.scored_rules).map((f) => f.min_recall)),
      },
      maxFalsePositiveRate: Math.max(
        ...Object.values(r.floors.scored_rules).map((f) => f.max_false_positive_rate),
      ),
      cleanFlagsPer1000: r.floors.unscored_rules.max_clean_flags_per_1000,
    },
  };
}

export const DETECTION: DetectionFigures = detectionFigures(report);

/** "the knot-shore chain, Jan 1, 2024 to Dec 31, 2025" */
export function scopeText(f: DetectionFigures = DETECTION): string {
  return `the ${f.chain} chain, ${formatIsoDate(f.window.start)} to ${formatIsoDate(f.window.end)}`;
}

/** "<caught> of <injected> injected store-days", with thousands separators. */
export function caughtText(s: Scored): string {
  return `${formatCount(s.caught)} of ${formatCount(s.injected)} injected store-days`;
}

/** "<false positives> of <clean> clean store-days", with thousands separators. */
export function falsePositiveText(s: Scored): string {
  return `${formatCount(s.falsePositives)} of ${formatCount(s.clean)} clean store-days`;
}

/** "every miss is a margin outlier (<n> missed)", or "nothing injected is missed". */
export function missesText(f: DetectionFigures = DETECTION): string {
  if (f.misses.length === 0) return "nothing injected is missed";
  const parts = f.misses.map((m) => `${m.type.replace(/_/g, " ")} (${formatCount(m.missed)} missed)`);
  return f.misses.length === 1 ? `every miss is a ${parts[0]}` : `the misses are ${parts.join(", ")}`;
}

/** "12.4", one decimal: a rate per 1,000 clean store-days. */
export function perThousandText(value: number): string {
  return value.toFixed(1);
}

/**
 * "recall at least 0.95 or 0.99, a false-positive rate at most 0.001, and at
 * most 6 clean-day flags per 1,000 clean store-days": the floors in a sentence.
 */
export function floorsText(f: DetectionFigures = DETECTION): string {
  const { lowest, highest } = f.floors.minRecall;
  const recall = lowest === highest ? `${lowest}` : `${lowest} or ${highest}`;
  return (
    `recall at least ${recall} and a false-positive rate at most ` +
    `${f.floors.maxFalsePositiveRate} for each scored rule, and at most ` +
    `${f.floors.cleanFlagsPer1000} clean-day flags per 1,000 clean store-days for each value rule`
  );
}

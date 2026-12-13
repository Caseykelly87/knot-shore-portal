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

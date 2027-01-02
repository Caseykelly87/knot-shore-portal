import { describe, it, expect } from "vitest";
import report from "@/fixtures/insights-detection-quality.json";
import {
  DETECTION,
  caughtText,
  detectionFigures,
  falsePositiveText,
  floorsText,
  missesText,
  perThousandText,
  scopeText,
} from "@/lib/about/detection-figures";
import type { DetectionQuality } from "@/lib/types";

describe("the detection figures the about pages quote", () => {
  it("come from the one report the portal holds, with its chain and window", () => {
    expect(DETECTION.chain).toBe("knot-shore");
    expect(DETECTION.window).toEqual(report.scope.window);
    expect(DETECTION.training).toEqual({
      caught: report.global.matched_pairs,
      injected: report.global.injected_pairs,
      falsePositives: report.false_positives,
      clean: report.negative_universe,
    });
    expect(DETECTION.holdout).toMatchObject({ seed: report.holdout.seed, caught: report.holdout.global.matched_pairs });
    expect(scopeText()).toBe("the knot-shore chain, Jan 1, 2024 to Dec 31, 2025");
  });

  it("name the anomaly types the scored rules missed, from the per-type counts", () => {
    const r = report as unknown as DetectionQuality;
    const missed = DETECTION.misses.reduce((sum, m) => sum + m.missed, 0);
    expect(missed).toBe(r.global.injected_pairs - r.global.matched_pairs);
    expect(DETECTION.misses.every((m) => m.missed > 0)).toBe(true);
  });

  it("read as sentences with thousands separators", () => {
    const f = { caught: 1, injected: 1234, falsePositives: 0, clean: 15253 };
    expect(caughtText(f)).toBe("1 of 1,234 injected store-days");
    expect(falsePositiveText(f)).toBe("0 of 15,253 clean store-days");
  });

  it("have no holdout when the report has none, and need a window", () => {
    const r = report as unknown as DetectionQuality;
    expect(detectionFigures({ ...r, holdout: null }).holdout).toBeNull();
    expect(() => detectionFigures({ ...r, scope: { ...r.scope, window: null } })).toThrow(/window/);
  });
});

describe("the floors and the year after the last fit", () => {
  it("read the time-based holdout and the rules above their ceiling from the report", () => {
    expect(DETECTION.timeHoldout).toEqual({
      seed: 42,
      fittedThrough: "2026-11-30",
      window: { start: "2026-12-01", end: "2027-11-30" },
      caught: 493,
      injected: 494,
      falsePositives: 0,
      clean: 9329,
    });
    expect(DETECTION.drift).toHaveLength(1);
    expect(DETECTION.drift[0]).toMatchObject({ rule: "labor_pct_band", ceiling: 6 });
    expect(perThousandText(DETECTION.drift[0].perThousand)).toBe("12.4");
  });

  it("state the floors in one sentence, read from the report", () => {
    expect(floorsText()).toBe(
      "recall at least 0.95 or 0.99 and a false-positive rate at most 0.001 for each scored rule, and at most 6 clean-day flags per 1,000 clean store-days for each value rule",
    );
  });

  it("have no time-based holdout or drift when the report has none", () => {
    const r = report as unknown as DetectionQuality;
    const { time_holdout: _later, ...rest } = r.floor_checks;
    const f = detectionFigures({ ...r, time_holdout: null, floor_checks: rest });
    expect(f.timeHoldout).toBeNull();
    expect(f.drift).toEqual([]);
  });
});

describe("missesText", () => {
  const base = DETECTION;
  it("names the one type the misses fall in, or each type", () => {
    expect(missesText({ ...base, misses: [] })).toBe("nothing injected is missed");
    expect(missesText({ ...base, misses: [{ type: "margin_outlier", missed: 4, injected: 167 }] })).toBe(
      "every miss is a margin outlier (4 missed)",
    );
    expect(
      missesText({
        ...base,
        misses: [
          { type: "duplicate_row", missed: 1, injected: 9 },
          { type: "margin_outlier", missed: 2, injected: 9 },
        ],
      }),
    ).toBe("the misses are duplicate row (1 missed), margin outlier (2 missed)");
  });
});

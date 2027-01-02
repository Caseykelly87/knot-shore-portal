import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { DetectionQuality } from "@/lib/types";
import { loadDetectionQualityFixture } from "@/lib/fixture-loader";
import { ruleLabel } from "@/lib/rule-catalog";

vi.mock("@/lib/detection-quality-data", async () => {
  const fetchDetectionQuality = vi.fn();
  return {
    fetchDetectionQuality,
    // The page reads the report with the data-through date; these tests
    // vary the report, so the page wrapper delegates to the mock above.
    fetchDetectionQualityPage: async () => ({
      report: await fetchDetectionQuality(),
      freshness: { source: "portal-fixture", dataThrough: "2025-12-31", stale: false, portalReason: "offline" },
    }),
  };
});

import { fetchDetectionQuality } from "@/lib/detection-quality-data";
import DetectionQualityPage from "@/app/about/detection-quality/page";

const mockFetch = vi.mocked(fetchDetectionQuality);

function buildPayload(overrides: Partial<DetectionQuality> = {}): DetectionQuality {
  return {
    global: { injected_pairs: 100, matched_pairs: 45, recall: 0.45 },
    by_anomaly_type: {
      missing_department: { injected: 40, matched: 40, recall: 1.0 },
      integrity_breach: { injected: 60, matched: 5, recall: 0.083 },
    },
    false_positive_rate: 0.05,
    false_positives: 50,
    negative_universe: 1000,
    flag_rate: 0.1,
    total_flags: 120,
    total_metric_rows: 1200,
    scored_rules: {
      department_coverage: {
        target_anomaly_types: ["missing_department"],
        target_store_days: 40,
        flagged_store_days: 40,
        true_positives: 40,
        recall: 1.0,
        false_positives: 0,
        other_injected_store_days: 0,
      },
      department_reconciliation: {
        target_anomaly_types: ["integrity_breach"],
        target_store_days: 60,
        flagged_store_days: 55,
        true_positives: 5,
        recall: 0.083,
        false_positives: 50,
        other_injected_store_days: 0,
      },
    },
    unscored_rules: {
      revenue_band: { flagged_store_days: 7, on_clean_store_days: 5, on_injected_store_days: 2 },
    },
    unlabelled_outlier_store_days: 5,
    scope: {
      matching: "store_day",
      injected_anomaly_types: ["integrity_breach", "missing_department"],
      scored_rule_ids: ["department_coverage", "department_reconciliation"],
      unscored_rule_ids: ["revenue_band"],
      global_and_false_positive_rate_cover: "scored_rules",
      thresholds_derived_from_this_data: true,
      limits: "These figures are a regression check on this sim, not an accuracy estimate.",
    },
    floors: {
      scored_rules: {
        department_coverage: { min_recall: 0.99, max_false_positive_rate: 0.001 },
        department_reconciliation: { min_recall: 0.99, max_false_positive_rate: 0.001 },
      },
      unscored_rules: { max_clean_flags_per_1000: 6 },
      blocking_data_sets: ["training", "holdout"],
    },
    floor_checks: {
      training: {
        blocks_build: true,
        passes: true,
        rules: {
          department_coverage: {
            recall: { value: 1, at_least: 0.99, at_most: null, passes: true },
            false_positive_rate: { value: 0, at_least: null, at_most: 0.001, passes: true },
          },
          department_reconciliation: {
            recall: { value: 0.995, at_least: 0.99, at_most: null, passes: true },
            false_positive_rate: { value: 0, at_least: null, at_most: 0.001, passes: true },
          },
          revenue_band: {
            clean_flags_per_1000: { value: 2.4, at_least: null, at_most: 6, passes: true },
          },
        },
      },
    },
    contract: {
      covers: "all_rules",
      blocking_data_sets: ["training", "holdout"],
      description: "Per-rule floors, a regression check on the simulation.",
      passes: true,
      reasons: [],
      shown_only_failures: [],
    },
    ...overrides,
  };
}

describe("/about/detection-quality page", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("renders the heading and the view-source link to evaluate_detection.py", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    expect(
      screen.getByRole("heading", { name: /detection quality/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view source on github/i })).toHaveAttribute(
      "href",
      expect.stringContaining("evaluate_detection.py"),
    );
  });

  it("shows the report's limits sentence", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    expect(screen.getByTestId("limits")).toHaveTextContent(
      "These figures are a regression check on this sim, not an accuracy estimate.",
    );
    expect(screen.getByTestId("thresholds-note")).toBeInTheDocument();
  });

  it("never shows the verdict without the rules it covers and its own description", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    const banner = screen.getByTestId("verdict-banner");
    expect(banner).toHaveAttribute("data-passes", "true");
    expect(within(banner).getByText("Hold")).toBeInTheDocument();
    const scope = within(banner).getByTestId("verdict-scope");
    expect(scope).toHaveTextContent("every rule, on the training seed and holdout seed.");
    expect(scope).toHaveTextContent("Per-rule floors, a regression check on the simulation.");
    expect(within(banner).queryByTestId("verdict-shown-only")).toBeNull();
    expect(
      within(banner).getByRole("link", { name: /detection-contract-thresholds decision/i }),
    ).toHaveAttribute("href", "/about/decisions#detection-contract-thresholds");
  });

  it("shows the failure reasons when the floor is broken", async () => {
    mockFetch.mockResolvedValue(
      buildPayload({
        contract: {
          ...buildPayload().contract,
          passes: false,
          reasons: ["training: department_reconciliation recall 0.97 below 0.99"],
        },
      }),
    );
    render(await DetectionQualityPage());

    const banner = screen.getByTestId("verdict-banner");
    expect(banner).toHaveAttribute("data-passes", "false");
    expect(within(banner).getByText("Broken")).toBeInTheDocument();
    expect(within(screen.getByTestId("verdict-reasons")).getByText(/recall 0.97 below 0.99/)).toBeInTheDocument();
  });

  it("lists scored rules with caught over injected and their false positives", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    const rows = within(screen.getByTestId("scored-table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    const cells = within(rows[1]).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("Department reconciliation");
    expect(cells[2]).toHaveTextContent("5 / 60");
    expect(cells[4]).toHaveTextContent("50");
  });

  it("lists unscored rules by flag counts only, with no recall", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    const table = screen.getByTestId("unscored-table");
    expect(within(table).queryByText(/recall/i)).toBeNull();
    const cells = within(within(table).getAllByRole("row")[1]).getAllByRole("cell");
    expect(cells.map((c) => c.textContent)).toEqual(["Revenue band", "7", "5", "2"]);
    expect(screen.getByTestId("unlabelled-summary")).toHaveTextContent(
      "5 clean store-days are flagged only by these rules.",
    );
  });

  it("does not present a single overall accuracy figure", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    const { container } = render(await DetectionQualityPage());

    expect(container.textContent).not.toMatch(
      /overall (accuracy|recall|rate)|\bPASS\b|detection accuracy of|\bproofs?\b|\bproves?\b|validated|generali[sz]/i,
    );
  });

  it("keeps the same banned wording out of the page when the holdout is absent", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    const { container } = render(await DetectionQualityPage());

    expect(container.textContent).not.toMatch(
      /overall (accuracy|recall|rate)|\bPASS\b|detection accuracy of|\bproofs?\b|\bproves?\b|validated|generali[sz]/i,
    );
  });

  it("shows the canonical numbers when serving the bundled fixture", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    render(await DetectionQualityPage());

    expect(screen.getByTestId("scored-summary")).toHaveTextContent(
      "Together these rules caught 824 of 828 injected store-days and flagged 0 of 15,253 clean store-days.",
    );
    expect(screen.getByTestId("unlabelled-summary")).toHaveTextContent(
      "141 clean store-days are flagged only by these rules. Across all 9 rules there are 1,199 flags over 16,081 store-days.",
    );
    const margin = within(screen.getByTestId("scored-table"))
      .getAllByRole("row")
      .find((r) => r.textContent?.includes("Gross margin band"))!;
    expect(margin).toHaveTextContent("163 / 167");
  });
});


describe("/about/detection-quality page, holdout block", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  function holdoutOf(fixture: DetectionQuality) {
    const h = fixture.holdout;
    if (!h) throw new Error("the bundled fixture has no holdout block");
    return h;
  }

  function cellsOf(table: HTMLElement, rowText: string): string[] {
    const row = within(table)
      .getAllByRole("row")
      .find((r) => r.textContent?.includes(rowText));
    if (!row) throw new Error(`no row containing ${rowText}`);
    return within(row)
      .getAllByRole("cell")
      .map((c) => c.textContent ?? "");
  }

  it("labels the holdout as fitted on the training seed and scored unchanged on the holdout seed", async () => {
    const fixture = loadDetectionQualityFixture();
    mockFetch.mockResolvedValue(fixture);
    render(await DetectionQualityPage());

    expect(screen.getByTestId("holdout-basis")).toHaveTextContent(
      `The thresholds were fitted on the training seed (${fixture.scope.training_seed}) and scored unchanged on the holdout seed (${holdoutOf(fixture).seed}).`,
    );
  });

  it("shows both seeds' scored totals and false-positive rates from the payload", async () => {
    const fixture = loadDetectionQualityFixture();
    const h = holdoutOf(fixture);
    mockFetch.mockResolvedValue(fixture);
    render(await DetectionQualityPage());

    const table = screen.getByTestId("holdout-summary-table");
    const caught = cellsOf(table, "Injected store-days caught");
    expect(caught[1]).toBe(
      `${fixture.global.matched_pairs} / ${fixture.global.injected_pairs}`,
    );
    expect(caught[2]).toBe(`${h.global.matched_pairs} / ${h.global.injected_pairs}`);
    const clean = cellsOf(table, "Clean store-days flagged");
    expect(clean[1]).toBe(
      `${fixture.false_positives} / ${fixture.negative_universe.toLocaleString("en-US")}`,
    );
    expect(clean[2]).toBe(`${h.false_positives} / ${h.negative_universe.toLocaleString("en-US")}`);
    expect(cellsOf(table, "False-positive rate").slice(1)).toEqual([
      `${(fixture.false_positive_rate * 100).toFixed(1)}%`,
      `${(h.false_positive_rate * 100).toFixed(1)}%`,
    ]);
  });

  it("lists every scored rule with caught over injected and false positives on both seeds", async () => {
    const fixture = loadDetectionQualityFixture();
    const h = holdoutOf(fixture);
    mockFetch.mockResolvedValue(fixture);
    render(await DetectionQualityPage());

    const table = screen.getByTestId("holdout-scored-table");
    for (const [rule, training] of Object.entries(fixture.scored_rules)) {
      const held = h.scored_rules[rule];
      const cells = cellsOf(table, ruleLabel(rule));
      expect(cells[1]).toBe(`${training.true_positives} / ${training.target_store_days}`);
      expect(cells[2]).toBe(String(training.false_positives));
      expect(cells[3]).toBe(`${held.true_positives} / ${held.target_store_days}`);
      expect(cells[4]).toBe(String(held.false_positives));
    }
    expect(within(table).getAllByRole("row")).toHaveLength(
      1 + Object.keys(fixture.scored_rules).length,
    );
  });

  it("shows the unscored rules' counts and unlabelled outliers for both seeds, with no recall", async () => {
    const fixture = loadDetectionQualityFixture();
    const h = holdoutOf(fixture);
    mockFetch.mockResolvedValue(fixture);
    render(await DetectionQualityPage());

    const table = screen.getByTestId("holdout-unscored-table");
    expect(within(table).queryByText(/^recall/i)).toBeNull();
    const rev = cellsOf(table, "Revenue band");
    expect(rev[1]).toBe(
      `${fixture.unscored_rules.revenue_band.flagged_store_days} / ${fixture.unscored_rules.revenue_band.on_clean_store_days}`,
    );
    expect(rev[2]).toBe(
      `${h.unscored_rules.revenue_band.flagged_store_days} / ${h.unscored_rules.revenue_band.on_clean_store_days}`,
    );
    expect(screen.getByTestId("holdout-unlabelled")).toHaveTextContent(
      `${fixture.unlabelled_outlier_store_days} on the training seed, ${h.unlabelled_outlier_store_days} on the holdout seed`,
    );
  });

  it("shows the bundled fixture's headline numbers", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    render(await DetectionQualityPage());

    const table = screen.getByTestId("holdout-summary-table");
    expect(cellsOf(table, "Injected store-days caught").slice(1)).toEqual(["824 / 828", "818 / 820"]);
    expect(cellsOf(table, "Clean store-days flagged").slice(1)).toEqual(["0 / 15,253", "0 / 15,261"]);
    const scored = screen.getByTestId("holdout-scored-table");
    expect(cellsOf(scored, "Department coverage")[3]).toBe("333 / 333");
    expect(cellsOf(scored, "Department reconciliation")[3]).toBe("326 / 326");
    expect(cellsOf(scored, "Gross margin band")[3]).toBe("159 / 161");
  });

  it("states what the holdout shows and what it does not", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    render(await DetectionQualityPage());

    const reading = screen.getByTestId("holdout-reading");
    expect(reading).toHaveTextContent(
      "The thresholds were fitted on the clean days of the training seed. They were not fitted to the holdout seed's injected rows or to its clean days.",
    );
    // The thresholds WERE fitted on the training seed's clean days; only the
    // holdout seed's rows and days are out of sample.
    expect(reading.textContent).not.toMatch(/not\s+fitted to the specific injected rows/);
    expect(reading.textContent).not.toMatch(/not\s+fitted[^.]*training seed/);
    expect(reading).toHaveTextContent(
      "other kinds of anomaly, other injection rates or other size ranges, because the simulator draws those from the same configuration for every seed",
    );
    expect(reading).toHaveTextContent("The floors are checked on both seeds, and a floor broken on either fails the build.");
  });

  it("counts the injected kinds and scored rules from the payload, not from typed-in words", async () => {
    const fixture = loadDetectionQualityFixture();
    const { gross_margin_band: _dropped, ...twoScored } = fixture.scored_rules;
    mockFetch.mockResolvedValue({
      ...fixture,
      scored_rules: twoScored,
      scope: {
        ...fixture.scope,
        injected_anomaly_types: [...fixture.scope.injected_anomaly_types, "late_delivery"],
      },
    });
    const { container } = render(await DetectionQualityPage());
    const text = (container.textContent ?? "").replace(/\s+/g, " ");

    expect(text).toContain("The sim injects five kinds of anomaly (");
    expect(text).toContain("The two scored rules together, on each seed.");
    expect(text).not.toContain("four kinds");
    expect(text).not.toContain("three scored rules");
  });

  it("shows the report's limits text whole", async () => {
    const fixture = loadDetectionQualityFixture();
    mockFetch.mockResolvedValue(fixture);
    render(await DetectionQualityPage());

    expect(screen.getByTestId("limits").textContent).toContain(fixture.scope.limits as string);
  });

  it("takes the verdict from the floor checks, not from the holdout's own figures", async () => {
    const fixture = loadDetectionQualityFixture();
    const h = holdoutOf(fixture);
    mockFetch.mockResolvedValue({
      ...fixture,
      holdout: {
        ...h,
        global: { injected_pairs: 100, matched_pairs: 1, recall: 0.01 },
        false_positive_rate: 0.9,
        false_positives: 900,
      },
    });
    render(await DetectionQualityPage());

    const banner = screen.getByTestId("verdict-banner");
    expect(banner).toHaveAttribute("data-passes", "true");
    expect(within(banner).getByText("Hold")).toBeInTheDocument();
    expect(screen.getByTestId("holdout-summary-table")).toHaveTextContent("1 / 100");
  });

  it.each([
    ["absent", {}],
    ["null", { holdout: null }],
  ])("renders the training results and one no-holdout line when holdout is %s", async (_name, extra) => {
    mockFetch.mockResolvedValue(buildPayload(extra));
    render(await DetectionQualityPage());

    expect(screen.getByTestId("holdout-absent")).toHaveTextContent(
      "No holdout was reported for this build",
    );
    expect(screen.queryByTestId("holdout-summary-table")).toBeNull();
    expect(screen.queryByTestId("holdout-reading")).toBeNull();
    expect(screen.getByTestId("scored-table")).toBeInTheDocument();
    expect(screen.getByTestId("verdict-banner")).toBeInTheDocument();
  });

  it("does not claim an out-of-sample check when the report says the thresholds were refit", async () => {
    const fixture = loadDetectionQualityFixture();
    mockFetch.mockResolvedValue({
      ...fixture,
      holdout: { ...holdoutOf(fixture), thresholds_refit: true },
    });
    render(await DetectionQualityPage());

    expect(screen.getByTestId("holdout-basis")).toHaveTextContent("not an out-of-sample check");
    expect(screen.getByTestId("holdout-basis").textContent).not.toMatch(/scored unchanged/);
  });

  it("renders a holdout when the scope has no window or training seed", async () => {
    const fixture = loadDetectionQualityFixture();
    const scope = { ...fixture.scope };
    delete scope.window;
    delete scope.training_seed;
    mockFetch.mockResolvedValue({ ...fixture, scope });
    render(await DetectionQualityPage());

    expect(screen.getByTestId("holdout-basis")).toHaveTextContent(
      "fitted on the training seed and scored unchanged on the holdout seed (43)",
    );
  });
});

describe("/about/detection-quality page, floors and the year after the last fit", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("lists every rule's floor with its check on each data set of the bundled report", async () => {
    const fixture = loadDetectionQualityFixture();
    mockFetch.mockResolvedValue(fixture);
    render(await DetectionQualityPage());

    const table = screen.getByTestId("floors-table");
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual([
      "Rule", "Check", "Floor", "Training seed", "Holdout seed", "Year after the last fit",
    ]);
    const labor = within(table)
      .getAllByRole("row")
      .find((r) => r.textContent?.includes(ruleLabel("labor_pct_band")))!;
    const cells = within(labor).getAllByRole("cell");
    expect(cells[1]).toHaveTextContent("Clean-day flags per 1,000");
    expect(cells[2]).toHaveTextContent("at most 6");
    expect(cells[3]).toHaveAttribute("data-passes", "true");
    expect(cells[4]).toHaveAttribute("data-passes", "true");
    expect(cells[5]).toHaveAttribute("data-passes", "false");
    expect(cells[5]).toHaveTextContent("12.4 breaks");
    // Every other check holds on every data set.
    const breaks = within(table).getAllByText("breaks");
    expect(breaks).toHaveLength(1);
  });

  it("states the labor band result plainly as a finding, with what, why and what is done", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    render(await DetectionQualityPage());

    expect(screen.getByTestId("time-holdout-basis")).toHaveTextContent(
      "The bands were last fitted on data through Nov 30, 2026. The sim generated Dec 1, 2026 to Nov 30, 2027 with the training seed (42), and the same rules, not refitted, caught 493 / 494 injected store-days and flagged 0 / 9,329 clean store-days with the scored rules.",
    );
    const finding = screen.getByTestId("labor-finding");
    expect(finding).toHaveTextContent(
      "the labor cost band flagged 12.4 clean store-days per 1,000, above its ceiling of 6",
    );
    expect(finding).toHaveTextContent("Every other rule held its floor.");
    expect(finding).toHaveTextContent("The sim raises labor cost 1.5% every January");
    expect(finding).toHaveTextContent("The rule is left unrefit on purpose.");
  });

  it("names the later year's break in the verdict banner without failing it", async () => {
    mockFetch.mockResolvedValue(loadDetectionQualityFixture());
    render(await DetectionQualityPage());

    const banner = screen.getByTestId("verdict-banner");
    expect(banner).toHaveAttribute("data-passes", "true");
    expect(within(banner).getByTestId("verdict-shown-only")).toHaveTextContent(
      "On the year after the last fit, one check breaks; that year is shown and does not fail the build",
    );
  });

  it("says so when the report has no time-based holdout, and shows no finding", async () => {
    mockFetch.mockResolvedValue(buildPayload());
    render(await DetectionQualityPage());

    expect(screen.getByTestId("time-holdout-absent")).toHaveTextContent(
      "No time-based holdout was reported for this build.",
    );
    expect(screen.queryByTestId("labor-finding")).toBeNull();
    const headers = within(screen.getByTestId("floors-table"))
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    expect(headers).toEqual(["Rule", "Check", "Floor", "Training seed"]);
  });

  it("says every rule held when the later year breaks nothing", async () => {
    const fixture = loadDetectionQualityFixture();
    const later = fixture.floor_checks.time_holdout;
    const labor = later.rules.labor_pct_band.clean_flags_per_1000;
    mockFetch.mockResolvedValue({
      ...fixture,
      floor_checks: {
        ...fixture.floor_checks,
        time_holdout: {
          ...later,
          passes: true,
          rules: {
            ...later.rules,
            labor_pct_band: { clean_flags_per_1000: { ...labor, value: 2.1, passes: true } },
          },
        },
      },
      contract: { ...fixture.contract, shown_only_failures: [] },
    });
    render(await DetectionQualityPage());

    expect(screen.getByTestId("time-holdout-no-drift")).toHaveTextContent(
      "Every rule held its floor in that year.",
    );
    expect(screen.queryByTestId("labor-finding")).toBeNull();
    expect(screen.queryByTestId("verdict-shown-only")).toBeNull();
  });
});

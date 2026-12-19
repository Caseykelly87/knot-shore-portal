import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import {
  API_BUNDLED_CHAIN,
  BACKUP_SCHEDULE_UTC,
  DAILY_DISPATCH_UTC,
  ETL_CANONICAL_CHAIN,
  ETL_MIGRATIONS,
} from "@/lib/about/platform-facts";
import { countWord } from "@/lib/formatters";
import { FALLBACK_RETRY_SECONDS } from "@/lib/api-mode";

/**
 * The copy (pages, components, about texts, READMEs) against the facts
 * that have gone stale before. Each check reads the facts from data or
 * from lib/about/platform-facts.ts and lists every file that disagrees,
 * so one failure names all the places to fix. The CHANGELOG is history
 * and is not read.
 */

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const SOURCES = [
  ...filesUnder("app"),
  ...filesUnder("components"),
  ...filesUnder("lib"),
  "README.md",
  "CONTRIBUTING.md",
  "__TESTING_NOTES.md",
  "scripts/README.md",
].filter((f) => /\.(tsx?|md)$/.test(f) && !f.startsWith(join("lib", "generated")));

// JSX wraps prose across lines, so compare with whitespace collapsed.
const COPY = SOURCES.map((file) => ({ file, text: readFileSync(file, "utf8").replace(/\s+/g, " ") }));

/** Every match of pattern in the copy, as "file: match". */
function findings(pattern: RegExp, keep: (match: RegExpMatchArray) => boolean = () => true): string[] {
  return COPY.flatMap(({ file, text }) =>
    Array.from(text.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`)))
      .filter(keep)
      .map((m) => `${file}: ${m[0]}`),
  );
}

const NUMBER = String.raw`(?:\d[\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty)`;

/** A number written before "stores"/"locations", or "N-store". "store-days" and "one store" are not counts of the chain. */
const STORE_COUNT = new RegExp(String.raw`\b${NUMBER}(?:\s+|-)(?:open\s+)?(?:stores|locations)\b|\b${NUMBER}-store\b`, "i");

describe("the copy against the facts", () => {
  it("states no store count: the chain grows, so counts come from the data", () => {
    // The pattern's reach, on the phrases that went stale before.
    for (const phrase of ["eight stores", "an 8-store chain", "24 open stores", "twenty locations"]) {
      expect(STORE_COUNT.test(phrase), phrase).toBe(true);
    }
    for (const phrase of ["16,081 store-days", "one store", "{count} stores", "8 x 10 x 731"]) {
      expect(STORE_COUNT.test(phrase), phrase).toBe(false);
    }
    expect(findings(STORE_COUNT)).toEqual([]);
  });

  it("gives the daily job's schedule as the dispatch and backup times and no other", () => {
    const times: string[] = [DAILY_DISPATCH_UTC, BACKUP_SCHEDULE_UTC];
    expect(findings(/\b\d{1,2}:\d{2} UTC\b/, (m) => !times.includes(m[0]))).toEqual([]);
  });

  it("does not say a failed daily run notifies no one: it opens an issue", () => {
    const noAlert = /nothing (?:is wired to notify|notifies) anyone|no alert is wired|has no alert on failure/i;
    expect(findings(noAlert)).toEqual([]);
  });

  it("does not say an expired token or a disabled schedule goes unalerted: the failed dispatch alerts", () => {
    const unalerted =
      /[^.]*\b(?:cannot|can't|can ?not|does not|doesn't|never) (?:raise an )?alert[^.]*\b(?:token|60[- ]day|disabl)[^.]*|[^.]*\b(?:token|60[- ]day|disabl)[^.]*\b(?:cannot|can't|can ?not|does not|doesn't|never) (?:raise an )?alert[^.]*/i;
    // The pattern's reach, on the wording that was wrong before.
    expect(unalerted.test("Two failures cannot alert because nothing runs to notice them: the dispatch token's expiry")).toBe(true);
    expect(unalerted.test("The dispatch token's expiry and GitHub's 60-day schedule disable cannot raise an alert")).toBe(true);
    expect(unalerted.test("The same alert catches an expired dispatch token")).toBe(false);
    expect(findings(unalerted)).toEqual([]);
  });

  it("counts the ETL's migrations as the ETL has them", () => {
    const count = new RegExp(String.raw`\b(${NUMBER}) Alembic migrations\b`, "i");
    expect(findings(count, (m) => ![String(ETL_MIGRATIONS.length), countWord(ETL_MIGRATIONS.length)].includes(m[1].toLowerCase()))).toEqual([]);
    const last = ETL_MIGRATIONS[ETL_MIGRATIONS.length - 1].id;
    expect(findings(/\b0001 to (\d{4})\b/, (m) => m[1] !== last)).toEqual([]);
  });

  it("never calls the ETL's and the API's parquet copies the same bytes: they hold different chains", () => {
    expect(ETL_CANONICAL_CHAIN).not.toBe(API_BUNDLED_CHAIN);
    // Any sentence that names both copies and calls them the same.
    const same = /\b(?:the same bytes|byte for byte|byte-identical|identical|the same (?:five )?files|copies of)\b/i;
    const etl = /\bETL\b|data\/processed\/canonical/;
    const api = /\bAPI\b|app\/fixtures/;
    const sameCopies = { test: (sentence: string) => same.test(sentence) && etl.test(sentence) && api.test(sentence) };
    // The pattern's reach, on the wordings that were wrong before.
    for (const wrong of [
      "The ETL's `data/processed/canonical/` and the API's `app/fixtures/` hold the same five files, byte for byte",
      "The bundled files in `app/fixtures/` are copies of the ETL's committed canonical files",
      "the ETL canonical and the API bundle are byte-identical",
    ]) {
      expect(sameCopies.test(wrong), wrong).toBe(true);
    }
    expect(sameCopies.test("The same seed gives byte-identical sim output on any machine")).toBe(false);
    expect(findings(/[^.]+/, (m) => sameCopies.test(m[0])).map((f) => f.slice(0, 160))).toEqual([]);
  });

  it("writes no detection figure into the copy: each is read from the one report the portal holds", () => {
    // "295 of 297 injected" and the like went stale when the chains split;
    // the pages render the figures from lib/about/detection-figures.ts.
    const ratio = /\b\d[\d,]* of (?:the |its )?\d[\d,]*\b/;
    const detection = /\binjected\b|\bclean store-days\b/i;
    expect(ratio.test("they flag 295 of the 297") && detection.test("297 injected store-days")).toBe(true);
    expect(findings(/[^.]+/, (m) => ratio.test(m[0]) && detection.test(m[0])).map((f) => f.slice(0, 160))).toEqual([]);
  });

  it("describes the fallback retry as Next 16 does it: every page after 5 minutes, none after an hour", () => {
    // Next 14.2 kept the home page's fallback for up to the hourly re-render;
    // on Next 16 every data page, the home page included, is rendered from the
    // API again on the first visit after FALLBACK_RETRY_SECONDS.
    const nextFourteen = /\bwithin (?:the|an) hour\b|\bup to an hour\b|\bhourly ceiling\b|\b14\.2\.35\b|under `\/index`/i;
    // The pattern's reach, on the wording that went stale.
    for (const old of [
      "it is built again from the API within the hour",
      "rendered again from the API within the hour (the hourly ceiling; usually after 5 minutes",
      "where 14.2.35 records the time under `/index`",
    ]) {
      expect(nextFourteen.test(old), old).toBe(true);
    }
    expect(nextFourteen.test("re-rendered at least hourly from the cached results")).toBe(false);
    expect(findings(nextFourteen)).toEqual([]);

    // Each place that explains the fallback names the retry, read from the setting.
    const retry = `after ${FALLBACK_RETRY_SECONDS / 60} minutes`;
    const explainers = ["README.md", join("components", "DataFreshness.tsx"), join("lib", "about", "decisions.ts"), join("app", "about", "portal", "page.tsx")];
    for (const file of explainers) {
      const text = COPY.find((c) => c.file === file)?.text ?? "";
      expect(text.includes(retry), `${file} says "${retry}"`).toBe(true);
    }
  });

  it("describes the public site as deployed and live", () => {
    // Phrases from when the site was offline only; the footer above them says Live Mode.
    const offlineOnly = /\bnot deployed\b|designed but not|what the public deployment runs|public Vercel deployment runs offline|offline mode as the public-deploy default/i;
    expect(findings(offlineOnly)).toEqual([]);
  });
});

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
    const sameCopies =
      /[^.]*\bETL\b[^.]*\b(?:canonical|bundled)\b[^.]*\b(?:are|is) (?:the same bytes|byte-identical|identical)\b[^.]*/i;
    expect(findings(sameCopies)).toEqual([]);
  });

  it("describes the public site as deployed and live", () => {
    // Phrases from when the site was offline only; the footer above them says Live Mode.
    const offlineOnly = /\bnot deployed\b|designed but not|what the public deployment runs|public Vercel deployment runs offline|offline mode as the public-deploy default/i;
    expect(findings(offlineOnly)).toEqual([]);
  });

  it("names no AI tool, vendor or model", () => {
    const toolNames = /\b(?:claude|anthropic|openai|chatgpt|gpt-\d\w*|copilot|gemini|generated with)\b/i;
    expect(findings(toolNames)).toEqual([]);
  });
});

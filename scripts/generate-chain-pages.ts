/**
 * Writes the store and department ids, and the list of pages the daily
 * job warms, from the API snapshots in fixtures/api-snapshots.
 *
 *     pnpm chain-pages          write lib/generated/chain-ids.ts and lib/warm-pages.ts
 *     pnpm chain-pages:check    exit 1 if either file differs from what would be written
 *
 * The ids come from the /summary/stores and /summary/departments
 * snapshots, so the drilldowns the build prerenders and the pages the
 * job warms follow the chain in the data, not a count in the code. Run
 * it after refreshing the snapshots.
 *
 * The warm list is the pages the build prerenders. It stays a literal
 * array of quoted paths in lib/warm-pages.ts, readable from the source
 * text with sed (tests/lib/warm-pages.test.ts runs that extraction). The
 * daily job takes its drilldown ids from the API at run time instead
 * (README, "Warming, required"), because stores open after the build.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const SNAPSHOTS = path.join(ROOT, "fixtures", "api-snapshots", "summary");
export const CHAIN_IDS_FILE = path.join(ROOT, "lib", "generated", "chain-ids.ts");
export const WARM_PAGES_FILE = path.join(ROOT, "lib", "warm-pages.ts");

/** The index and insight pages, warmed first and in this order. */
export const INDEX_PAGES = ["/", "/stores", "/departments", "/exceptions", "/about/detection-quality"];

export interface ChainIds {
  storeIds: number[];
  departmentIds: number[];
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

/** Store and department ids, ascending, from the two index snapshots. */
export function readChainIds(): ChainIds {
  const stores = readJson<{ stores: Array<{ store_id: number }> }>(path.join(SNAPSHOTS, "stores.json"));
  const departments = readJson<{ departments: Array<{ department_id: number }> }>(
    path.join(SNAPSHOTS, "departments.json"),
  );
  return {
    storeIds: stores.stores.map((s) => s.store_id).sort((a, b) => a - b),
    departmentIds: departments.departments.map((d) => d.department_id).sort((a, b) => a - b),
  };
}

/** Every page the daily job warms: the index pages, then each store and department. */
export function warmPaths(ids: ChainIds): string[] {
  return [
    ...INDEX_PAGES,
    ...ids.storeIds.map((id) => `/stores/${id}`),
    ...ids.departmentIds.map((id) => `/departments/${id}`),
  ];
}

export function chainIdsSource(ids: ChainIds): string {
  return [
    "// Written by scripts/generate-chain-pages.ts from the /summary/stores and",
    "// /summary/departments snapshots in fixtures/api-snapshots. Do not edit;",
    "// run `pnpm chain-pages` after refreshing the snapshots.",
    "",
    `export const STORE_IDS: readonly number[] = [${ids.storeIds.join(", ")}];`,
    "",
    `export const DEPARTMENT_IDS: readonly number[] = [${ids.departmentIds.join(", ")}];`,
    "",
  ].join("\n");
}

export function warmPagesSource(ids: ChainIds): string {
  const paths = warmPaths(ids).map((p) => `  "${p}",`);
  return [
    "/**",
    " * The pages the build prerenders from API data: the five index and",
    " * insight pages, then the drilldown of every store and department in the",
    " * snapshots. The daily job warms the five index pages and a drilldown for",
    " * every store and department the API lists at run time (README,",
    " * \"Warming, required\"), which includes stores opened after the build.",
    " *",
    " * Written by scripts/generate-chain-pages.ts from the store and department",
    " * ids in the API snapshots (lib/generated/chain-ids.ts holds the same ids).",
    " * Do not edit; run `pnpm chain-pages` after refreshing the snapshots.",
    " * Every path stays a literal string, so the list can be read from the",
    " * source text (the quoted paths up to the closing bracket).",
    " */",
    "export const PAGES_TO_WARM = [",
    ...paths,
    "] as const;",
    "",
  ].join("\n");
}

function sameText(file: string, expected: string): boolean {
  try {
    return readFileSync(file, "utf8").replace(/\r\n/g, "\n") === expected;
  } catch {
    return false;
  }
}

function main(argv: string[]): number {
  const ids = readChainIds();
  const outputs: Array<[string, string]> = [
    [CHAIN_IDS_FILE, chainIdsSource(ids)],
    [WARM_PAGES_FILE, warmPagesSource(ids)],
  ];
  if (argv.includes("--check")) {
    const stale = outputs.filter(([file, text]) => !sameText(file, text));
    for (const [file] of stale) {
      console.error(`${path.relative(ROOT, file)} is not what scripts/generate-chain-pages.ts writes`);
    }
    if (stale.length === 0) console.log("chain ids and warm list match the snapshots");
    return stale.length === 0 ? 0 : 1;
  }
  for (const [file, text] of outputs) writeFileSync(file, text);
  console.log(`wrote ${outputs.map(([file]) => path.relative(ROOT, file)).join(" and ")}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  process.exit(main(process.argv.slice(2)));
}

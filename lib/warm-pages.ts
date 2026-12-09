/**
 * The prerendered pages built from API data: the five index and insight
 * pages, then every store and department drilldown. After a successful
 * POST /api/revalidate the daily job must request each of them once and
 * check that its HTML carries data-source="database" and the expected
 * data-through date, so they are rendered while the API is awake and a
 * fallback is caught at once.
 *
 * Written by scripts/generate-chain-pages.ts from the store and department
 * ids in the API snapshots (lib/generated/chain-ids.ts holds the same ids).
 * Do not edit; run `pnpm chain-pages` after refreshing the snapshots. The
 * platform reads this list from the source text (the quoted paths up to
 * the closing bracket), so every path stays a literal string here.
 */
export const PAGES_TO_WARM = [
  "/",
  "/stores",
  "/departments",
  "/exceptions",
  "/about/detection-quality",
  "/stores/1",
  "/stores/2",
  "/stores/3",
  "/stores/4",
  "/stores/5",
  "/stores/6",
  "/stores/7",
  "/stores/8",
  "/stores/9",
  "/stores/10",
  "/stores/11",
  "/stores/12",
  "/stores/13",
  "/stores/14",
  "/stores/15",
  "/stores/16",
  "/stores/17",
  "/stores/18",
  "/stores/19",
  "/stores/20",
  "/stores/21",
  "/stores/22",
  "/stores/23",
  "/stores/24",
  "/departments/1",
  "/departments/2",
  "/departments/3",
  "/departments/4",
  "/departments/5",
  "/departments/6",
  "/departments/7",
  "/departments/8",
  "/departments/9",
  "/departments/10",
] as const;

/**
 * The prerendered pages built from API data. After a successful
 * POST /api/revalidate the daily job must request each of them once and
 * check that its HTML carries data-source="database" and the expected
 * data-through date, so they are rendered while the API is awake and a
 * fallback is caught at once. The drilldowns are rendered per request and
 * need no warming.
 */
export const PAGES_TO_WARM = [
  "/",
  "/stores",
  "/departments",
  "/exceptions",
  "/about/detection-quality",
] as const;

/**
 * Which requests a bundled copy can answer for an unreachable API.
 *
 * The copy stands in for the API only when it holds every row the request
 * asks for. The API's rows run to the present, so a request with no end
 * date, or one that ends after the copy's last date, reaches past the copy;
 * a trimmed copy also lacks the rows before its first date. Such a request
 * gets a 503 that names the copy's last date (unavailableBody), never the
 * copy's rows, which would read as zero sales or zero flags.
 *
 * Offline mode applies the same rule, with one difference: the frozen
 * window is all the data there is, so a request without an end date ends
 * where the copy ends, and an undated copy (the store list) describes it.
 * A trimmed copy still lacks the rows before its first date, so such a
 * range gets a 503 (offlineUnavailableBody), not an empty page.
 *
 * Rules shared with the API: a request whose range is not inside its
 * bundled files answers 503 when its database is not serving.
 */

export interface FixtureCoverage {
  /** First date the copy holds every row from; null when it starts with the data itself. */
  start: string | null;
  /** Last date the copy holds. */
  end: string;
  /**
   * The copy is one answer for exactly start..end (an aggregate), so only
   * a request for that range can be answered from it.
   */
  exact?: boolean;
  /** The copy has no date range and describes the data as of `end` (a dimension), so it answers nothing during an outage. */
  never?: boolean;
}

/** Seconds a caller should wait before asking again during an outage. */
export const OUTAGE_RETRY_AFTER_SECONDS = 30;

export function coversRequest(
  coverage: FixtureCoverage,
  params: URLSearchParams,
  mode: "fallback" | "offline" = "fallback",
): boolean {
  if (coverage.never) return mode === "offline";
  const from = params.get("start_date");
  const to = params.get("end_date");
  if (coverage.exact) return from === coverage.start && to === coverage.end;
  if (to === null ? mode === "fallback" : to > coverage.end) return false;
  if (coverage.start === null) return true;
  return from !== null && from >= coverage.start;
}

export function unavailableBody(coverage: FixtureCoverage) {
  return {
    detail: `The API cannot be reached, and the portal's copy holds data through ${coverage.end} only, so this request has no answer now.`,
    reason: "upstream_unreachable",
    data_through: coverage.end,
  };
}

export function offlineUnavailableBody(coverage: FixtureCoverage) {
  const span = coverage.start === null ? `through ${coverage.end}` : `${coverage.start} to ${coverage.end}`;
  return {
    detail: `The portal's offline copy holds this route's data ${span} only, so this request has no answer here.`,
    reason: "not_in_offline_copy",
    data_through: coverage.end,
  };
}

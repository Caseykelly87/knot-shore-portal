/**
 * Server loader for the /exceptions page: one page of flags for the view
 * in the URL.
 *
 * Online, the API's /summary/exceptions filters and pages the flags; the
 * request carries the view (lib/exceptions-query.ts), so each view is
 * cached once under the data tag and cleared with the rest after a
 * pipeline run. /summary/stores, which the /stores page caches under the
 * same tag, names the stores in the filter. Offline, and when the API
 * fails, the same view is answered from the API's snapshots
 * (queryExceptionsSnapshot), so both paths give one shape.
 *
 * The browser receives one page of rows. Nothing here filters rows for
 * the client.
 */

import { queryExceptionsSnapshot, toExceptionRow, type ExceptionRow, type ExceptionsBody } from "@/lib/exceptions-data";
import {
  EXCEPTIONS_PAGE_SIZE,
  MAX_EXCEPTIONS_PAGE,
  exceptionsApiPath,
  type ExceptionsQuery,
} from "@/lib/exceptions-query";
import { loadPageData } from "@/lib/page-data";
import { fetchUpstreamJson } from "@/lib/upstream";
import { validateExceptionsSummary, validateStoresSummary } from "@/lib/summary-validate";
import { summaryFreshness, type PageFreshness } from "@/lib/data-source-state";
import { loadExceptionsSnapshot, loadStoresSnapshot } from "@/lib/api-snapshots";
import type { ExceptionsSummaryPayload, StoresSummaryPayload, SummaryBody } from "@/lib/api-types";

/** The whole date window, whatever the severity, rule or store filter. */
export interface ExceptionsWindow {
  severityCounts: { info: number; warning: number; critical: number };
  /** Every flag in the window. */
  total: number;
  /** Store rows in the window (each store from the day it opened); null when unknown. */
  storeDays: number | null;
  start: string | null;
  end: string | null;
}

export interface ExceptionsPageData {
  query: ExceptionsQuery;
  /** This page's rows, newest first. */
  rows: ExceptionRow[];
  /** Flags that match the filters. */
  total: number;
  pageSize: number;
  /** Pages of matching flags the API can serve; 0 when nothing matches. */
  pageCount: number;
  window: ExceptionsWindow;
  /** Values for the rule filter: the window's rules, plus the URL's rule if the window has none of it. */
  ruleOptions: string[];
  /** Values for the store filter, with names. */
  storeOptions: Array<{ id: number; name: string }>;
  /** Set when the answer came from a snapshot that holds only the newest flags of its window. */
  offlineCopy: { held: number; of: number } | null;
  freshness: PageFreshness;
}

type StoreNames = Map<number, string>;

function storeNamesFrom(stores: SummaryBody<StoresSummaryPayload>, page: ExceptionsBody): StoreNames {
  const names: StoreNames = new Map();
  for (const s of stores.stores) if (s.store_name) names.set(s.store_id, s.store_name);
  for (const i of page.items) if (i.store_name && !names.has(i.store_id)) names.set(i.store_id, i.store_name);
  return names;
}

/** Maps one exceptions answer, live or from the snapshot, onto the page. */
export function shapeExceptionsPage(
  body: ExceptionsBody,
  query: ExceptionsQuery,
  names: StoreNames,
): Omit<ExceptionsPageData, "offlineCopy" | "freshness"> {
  const counts = body.severity_counts;
  const ruleOptions = [...body.rule_ids];
  if (query.ruleId && !ruleOptions.includes(query.ruleId)) ruleOptions.push(query.ruleId);
  const storeIds = [...body.store_ids];
  if (query.storeId !== undefined && !storeIds.includes(query.storeId)) storeIds.push(query.storeId);
  storeIds.sort((a, b) => a - b);

  return {
    query,
    rows: body.items.map(toExceptionRow),
    total: body.total,
    pageSize: EXCEPTIONS_PAGE_SIZE,
    pageCount: Math.min(Math.ceil(body.total / EXCEPTIONS_PAGE_SIZE), MAX_EXCEPTIONS_PAGE),
    window: {
      severityCounts: { info: counts.info, warning: counts.warning, critical: counts.critical },
      total: counts.info + counts.warning + counts.critical,
      storeDays: typeof body.store_days === "number" ? body.store_days : null,
      start: body.window?.start ?? null,
      end: body.window?.end ?? null,
    },
    ruleOptions,
    storeOptions: storeIds.map((id) => ({ id, name: names.get(id) ?? `Store ${id}` })),
  };
}

export async function fetchExceptionsPage(query: ExceptionsQuery): Promise<ExceptionsPageData> {
  return loadPageData("exceptions", {
    online: async (budget) => {
      const [summary, stores] = await Promise.all([
        fetchUpstreamJson<ExceptionsSummaryPayload>(exceptionsApiPath(query), budget, {
          validate: validateExceptionsSummary,
        }),
        fetchUpstreamJson<StoresSummaryPayload>("/summary/stores", budget, {
          validate: validateStoresSummary,
        }),
      ]);
      return {
        ...shapeExceptionsPage(summary, query, storeNamesFrom(stores, summary)),
        offlineCopy: null,
        freshness: summaryFreshness(summary),
      };
    },
    offline: async (freshness) => {
      const [snapshot, stores] = await Promise.all([loadExceptionsSnapshot(), loadStoresSnapshot()]);
      const body = queryExceptionsSnapshot(snapshot, query);
      return {
        ...shapeExceptionsPage(body, query, storeNamesFrom(stores, body)),
        offlineCopy: snapshot.total > snapshot.items.length ? { held: snapshot.items.length, of: snapshot.total } : null,
        freshness,
      };
    },
  });
}

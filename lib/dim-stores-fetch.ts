/**
 * Online-mode fetch of the store dimension through the portal's own
 * /api/dim-stores route. Every page fetcher that needs store names uses
 * this, so they all record a fixture fallback for the mode indicator
 * and fail the same way on an error status.
 */

import { trackResponse } from "@/lib/data-source-state";

export async function fetchDimStores<T>(base: string): Promise<T[]> {
  const res = await fetch(`${base}/api/dim-stores`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`dim-stores fetch failed: status ${res.status}`);
  }
  trackResponse(res);
  return (await res.json()) as T[];
}

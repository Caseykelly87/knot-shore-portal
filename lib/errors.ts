/**
 * Raised by a page loader when the entity a page asked for does not exist
 * in the data (a store id missing from dim_stores or from the snapshots,
 * an unknown department).
 * Pages turn this, and only this, into a 404; every other error goes to
 * the route's error boundary, so an upstream outage is not reported as
 * "not found".
 */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/**
 * Raised by a store page's loader when the API failed and the offline
 * snapshots have no copy of the store. The live chain opens stores after
 * the portal is built, so a missing snapshot during an outage does not
 * show that the store is unknown; the page says it has no offline copy
 * instead of answering 404, and is rendered again within minutes
 * (the fallback has already shortened the page's lifetime).
 */
export class NoOfflineCopyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoOfflineCopyError";
  }
}

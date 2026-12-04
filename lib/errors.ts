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

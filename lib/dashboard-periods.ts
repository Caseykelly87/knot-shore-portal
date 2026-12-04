/**
 * The comparison periods behind the dashboard's and the department
 * drilldown's PoP and YoY changes.
 *
 * The API chooses the periods (the latest three complete months, the
 * three months before them and the same months a year earlier) and
 * reports each period's figures. The portal only works out the
 * proportional change between two of them, with computeDelta.
 */

export interface DashboardPeriod {
  start: string;
  end: string;
}

export interface DashboardPeriods {
  recent: DashboardPeriod;
  pop: DashboardPeriod | null;
  yoy: DashboardPeriod | null;
}

/** Proportional change from baseline to recent; null without a baseline or with a zero one. */
export function computeDelta(recent: number, baseline: number | null): number | null {
  if (baseline === null) return null;
  if (baseline === 0) return null;
  return (recent - baseline) / baseline;
}

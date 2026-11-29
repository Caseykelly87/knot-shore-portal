/**
 * Period boundary derivation for the dashboard's PoP and YoY deltas.
 *
 * computeDashboardPeriods() takes the data window (the actual min/max
 * dates present in store-metrics) and derives three periods:
 *
 * - recent: the latest three complete months of the window
 * - pop:    the same number of months immediately before recent
 * - yoy:    the same calendar months one year before recent
 *
 * Three months is short enough that, unlike a twelve-month recent
 * period, PoP (the three months before) and YoY (the same months last
 * year) are different periods, and long enough to smooth out
 * week-to-week noise. A month is complete when the data reaches its last
 * day; a window ending mid-month drops that month from recent. Windows
 * shorter than six complete months shrink recent to half the window so a
 * PoP is still possible; a single-month window gets no comparisons.
 *
 * comparisonPeriodsFor() holds the rule for any month-aligned recent
 * range. A comparison is reported only when the data window covers the
 * whole comparison period; a period that would start before the first
 * date in the data, including a partial first month, is null.
 *
 * Dates are treated as calendar days in UTC; ISO YYYY-MM-DD strings
 * round-trip through Date with UTC midnight to avoid timezone drift.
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

function parseDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function firstDayOfMonth(year: number, monthZeroBased: number): Date {
  return new Date(Date.UTC(year, monthZeroBased, 1));
}

function lastDayOfMonth(year: number, monthZeroBased: number): Date {
  return new Date(Date.UTC(year, monthZeroBased + 1, 0));
}

function monthSpan(start: Date, end: Date): number {
  return (
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth()) +
    1
  );
}

interface MonthCoord {
  year: number;
  month: number;
}

function addMonths(coord: MonthCoord, delta: number): MonthCoord {
  const totalMonths = coord.year * 12 + coord.month + delta;
  return { year: Math.floor(totalMonths / 12), month: ((totalMonths % 12) + 12) % 12 };
}

function periodFromMonths(start: MonthCoord, end: MonthCoord): DashboardPeriod {
  return {
    start: formatDate(firstDayOfMonth(start.year, start.month)),
    end: formatDate(lastDayOfMonth(end.year, end.month)),
  };
}

const RECENT_MONTHS = 3;

function coordOf(date: Date): MonthCoord {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
}

export interface ComparisonPeriods {
  pop: DashboardPeriod | null;
  yoy: DashboardPeriod | null;
}

/**
 * PoP and YoY periods for a recent range that starts on the first day of
 * a month and ends on the last day of a month. Either is null when it
 * would start before windowStartIso.
 */
export function comparisonPeriodsFor(
  recent: DashboardPeriod,
  windowStartIso: string,
): ComparisonPeriods {
  const recentStart = coordOf(parseDate(recent.start));
  const recentEnd = coordOf(parseDate(recent.end));
  const length = monthSpan(parseDate(recent.start), parseDate(recent.end));

  const popEnd = addMonths(recentStart, -1);
  const pop = periodFromMonths(addMonths(popEnd, -(length - 1)), popEnd);
  const yoy = periodFromMonths(addMonths(recentStart, -12), addMonths(recentEnd, -12));

  return {
    pop: pop.start >= windowStartIso ? pop : null,
    yoy: yoy.start >= windowStartIso ? yoy : null,
  };
}

export function computeDashboardPeriods(
  windowStartIso: string | null,
  windowEndIso: string | null,
): DashboardPeriods | null {
  if (!windowStartIso || !windowEndIso) return null;

  const windowStart = parseDate(windowStartIso);
  const windowEnd = parseDate(windowEndIso);
  if (windowEnd < windowStart) return null;

  // A window that ends mid-month has an incomplete last month. Recent
  // ends on the last complete month so it never sums a partial month
  // against full comparison months.
  const lastDay = lastDayOfMonth(windowEnd.getUTCFullYear(), windowEnd.getUTCMonth());
  const endCoord =
    windowEnd.getUTCDate() === lastDay.getUTCDate()
      ? coordOf(windowEnd)
      : addMonths(coordOf(windowEnd), -1);
  const completeEnd = lastDayOfMonth(endCoord.year, endCoord.month);

  const totalMonths = completeEnd < windowStart ? 0 : monthSpan(windowStart, completeEnd);
  if (totalMonths < 2) {
    return {
      recent: { start: windowStartIso, end: windowEndIso },
      pop: null,
      yoy: null,
    };
  }

  const recentLength = Math.min(RECENT_MONTHS, Math.floor(totalMonths / 2));
  const recent = periodFromMonths(addMonths(endCoord, -(recentLength - 1)), endCoord);
  const { pop, yoy } = comparisonPeriodsFor(recent, windowStartIso);
  return { recent, pop, yoy };
}

export interface KPIDelta {
  pop: number | null;
  yoy: number | null;
}

export function computeDelta(recent: number, baseline: number | null): number | null {
  if (baseline === null) return null;
  if (baseline === 0) return null;
  return (recent - baseline) / baseline;
}

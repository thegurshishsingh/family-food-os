const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Format a local Date as YYYY-MM-DD using the user's local calendar fields. */
export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parse YYYY-MM-DD into numeric parts; returns null if invalid. */
function parseDateParts(dateStr: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** Add calendar days to a YYYY-MM-DD string without local/UTC timezone drift. */
export function addDaysToDateString(dateStr: string, days: number): string {
  const p = parseDateParts(dateStr);
  if (!p) return dateStr;
  const utc = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Day of week for a YYYY-MM-DD string where 0=Monday .. 6=Sunday. */
export function getWeekdayMon0(dateStr: string): number {
  const p = parseDateParts(dateStr);
  if (!p) return 0;
  const jsDay = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1;
}

/** Monday (YYYY-MM-DD) of the week containing localDateStr. */
export function getMondayForDate(localDateStr: string): string {
  const dow = getWeekdayMon0(localDateStr);
  return addDaysToDateString(localDateStr, -dow);
}

/**
 * Determine week_start (Monday YYYY-MM-DD) for a newly generated plan.
 * - Partial-week plans, replans, and full-week plans generated on a Monday
 *   belong to the current week.
 * - Full-week plans generated Tue–Sun belong to the upcoming Monday.
 */
export function computePlanWeekStart(
  localDateStr: string,
  opts: { isPartialWeek?: boolean; isReplan?: boolean } = {},
): string {
  const currentMonday = getMondayForDate(localDateStr);
  const dow = getWeekdayMon0(localDateStr);
  if (opts.isPartialWeek || opts.isReplan || dow === 0) {
    return currentMonday;
  }
  return addDaysToDateString(currentMonday, 7);
}

/** True when today's local date falls within [weekStart, weekStart + 6]. */
export function isPlanCurrentWeek(weekStart: string, localDateStr: string = getLocalDateString()): boolean {
  const weekEnd = addDaysToDateString(weekStart, 6);
  return localDateStr >= weekStart && localDateStr <= weekEnd;
}

/** True when the plan's Monday is strictly after today's local date. */
export function isPlanFutureWeek(weekStart: string, localDateStr: string = getLocalDateString()): boolean {
  return weekStart > localDateStr;
}

/**
 * Format a Monday YYYY-MM-DD as a human date range, e.g. "Dec 7 to 13" or "Nov 30 to Dec 6".
 */
export function formatWeekRange(weekStart: string, opts?: { includeYear?: boolean }): string {
  const start = parseDateParts(weekStart);
  const endStr = addDaysToDateString(weekStart, 6);
  const end = parseDateParts(endStr);
  if (!start || !end) return weekStart;

  const startMonth = SHORT_MONTHS[start.m - 1];
  const endMonth = SHORT_MONTHS[end.m - 1];

  if (start.y !== end.y) {
    return `${startMonth} ${start.d}, ${start.y} to ${endMonth} ${end.d}, ${end.y}`;
  }
  const yearSuffix = opts?.includeYear ? `, ${start.y}` : "";
  if (start.m === end.m) {
    return `${startMonth} ${start.d} to ${end.d}${yearSuffix}`;
  }
  return `${startMonth} ${start.d} to ${endMonth} ${end.d}${yearSuffix}`;
}

/** Format a YYYY-MM-DD as "Monday, Dec 7". */
export function formatStartDay(dateStr: string): string {
  const p = parseDateParts(dateStr);
  if (!p) return dateStr;
  const jsDay = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return `${FULL_DAYS[jsDay]}, ${SHORT_MONTHS[p.m - 1]} ${p.d}`;
}
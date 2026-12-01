function parseDateParts(dateStr: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || "").trim());
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const p = parseDateParts(dateStr);
  if (!p) return dateStr;
  const utc = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utc.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 0 = Monday .. 6 = Sunday */
export function getWeekdayMon0(dateStr: string): number {
  const p = parseDateParts(dateStr);
  if (!p) return 0;
  const jsDay = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

export function getMondayForDate(localDateStr: string): string {
  const dow = getWeekdayMon0(localDateStr);
  return addDaysToDateString(localDateStr, -dow);
}

/**
 * Resolve the user's local YYYY-MM-DD date from an explicit local_date string,
 * or by formatting the current instant in the provided IANA timezone,
 * falling back to UTC only when neither is supplied.
 */
export function resolveUserLocalDate(localDate?: string | null, timezone?: string | null): string {
  if (localDate && parseDateParts(localDate)) return localDate.trim();
  if (timezone) {
    try {
      const formatted = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      if (parseDateParts(formatted)) return formatted;
    } catch {
      // Invalid timezone string — fall through to UTC date
    }
  }
  return new Date().toISOString().split("T")[0];
}

/**
 * Compute week_start (Monday YYYY-MM-DD) from the user's local date:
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
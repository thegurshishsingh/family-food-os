import { addDaysToDateString, formatWeekRange } from "@/lib/weekDates";

/** Hour of the device's local day from which the dinner check-in leads the planner. */
export const CHECK_IN_FIRST_FROM_HOUR = 18;

/**
 * Before 6:00 PM the week's plan comes first; from 6:00 PM to midnight the dinner check-in does.
 * Right after a plan is created the plan always comes first.
 */
export function isCheckInFirst(now: Date, justGenerated = false): boolean {
  if (justGenerated) return false;
  return now.getHours() >= CHECK_IN_FIRST_FROM_HOUR;
}

/**
 * Which week the planner opens on. This week, except on Saturday or Sunday when every
 * remaining night of this week is already logged and next week's plan exists.
 */
export function weekToOpen(input: {
  todayDow: number; // 0 = Monday … 6 = Sunday
  thisWeekStart: string;
  nextWeekExists: boolean;
  /** day_of_week of this week's planned nights from today on that are not logged yet */
  remainingUnloggedDows: number[];
}): string {
  const weekend = input.todayDow >= 5;
  const nothingLeft = input.remainingUnloggedDows.filter((dow) => dow >= input.todayDow).length === 0;
  if (weekend && nothingLeft && input.nextWeekExists) return addDaysToDateString(input.thisWeekStart, 7);
  return input.thisWeekStart;
}

/** "This week · Dec 14–20" / "Next week · Dec 28–Jan 3" */
export function weekSwitchLabel(kind: "this" | "next", weekStart: string): string {
  const range = formatWeekRange(weekStart).replace(/, \d{4}/g, "").replace(" to ", "–");
  return `${kind === "this" ? "This week" : "Next week"} · ${range}`;
}

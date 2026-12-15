import { loggedPlanDayIds } from "./loggedDinners";
import { addDaysToDateString, getMondayForDate, getWeekdayMon0 } from "./weekDates";

export function getRecapWeekStart(today: string): string | null {
  const dow = getWeekdayMon0(today);
  return dow === 6 ? getMondayForDate(today)
    : dow === 0 ? addDaysToDateString(today, -7) : null;
}

export interface RecapDay {
  id: string;
  day_of_week: number;
  meal_name: string;
  meal_mode?: string | null;
  was_swapped?: boolean | null;
}
export interface RecapWeek { week_start: string; plan_days: RecapDay[] }
export interface RecapLog {
  plan_date: string | null;
  plan_day_id: string | null;
  outcome: string | null;
  tags?: string[] | null;
}
export interface RecapRating { plan_day_id: string | null; feedback: string }

function outcomeLabel(log: RecapLog): string | null {
  const tags = log.tags ?? [];
  if (tags.includes("ate_out") || log.outcome === "ate_out") return "ate out";
  if (["ordered_out", "ordered_in"].includes(log.outcome ?? "")) return "ordered in";
  if (log.outcome === "leftovers") return "leftovers";
  if (log.outcome === "skipped") return "skipped";
  if (["cooked", "cooked_loved", "cooked_fine", "too_hard", "kids_refused", "not_again"].includes(log.outcome ?? "")) return "cooked";
  if (tags.includes("cooked_it")) return "cooked";
  return null;
}

/** Coverage comes only from logged_dinners, with check-ins taking precedence for outcomes. */
export function buildWeekRecap(weekStart: string, weeks: RecapWeek[], logs: RecapLog[], checkins: RecapLog[], ratings: RecapRating[], today: string) {
  const history = [...weeks].filter(w => w.week_start <= weekStart)
    .sort((a, b) => b.week_start.localeCompare(a.week_start)).slice(0, 3);
  const week = history.find(w => w.week_start === weekStart);
  if (!week) return null;
  const dates = new Map<string, RecapDay>();
  const dayDates = new Map<string, string>();
  for (const w of history) for (const day of w.plan_days) {
    const date = addDaysToDateString(w.week_start, day.day_of_week);
    dates.set(date, day);
    dayDates.set(day.id, date);
  }
  const byDate = new Map<string, RecapLog>();
  for (const log of logs) {
    const date = log.plan_date ?? (log.plan_day_id ? dayDates.get(log.plan_day_id) : undefined);
    if (date && dates.has(date)) byDate.set(date, log);
  }
  const outcomes = new Map(byDate);
  for (const log of checkins) {
    const date = log.plan_date ?? (log.plan_day_id ? dayDates.get(log.plan_day_id) : undefined);
    if (date && byDate.has(date)) outcomes.set(date, log);
  }
  const currentDates = new Set(week.plan_days.map(d => addDaysToDateString(weekStart, d.day_of_week)));
  const breakdown: Record<string, number> = {};
  const logged = loggedPlanDayIds(weekStart, week.plan_days, logs).size;
  for (const [date] of byDate) if (currentDates.has(date)) {
    const log = outcomes.get(date);
    const label = log ? outcomeLabel(log) : null;
    if (label) breakdown[label] = (breakdown[label] ?? 0) + 1;
  }
  const lovedIds = new Set(ratings.filter(r => r.feedback === "loved").map(r => r.plan_day_id));
  const loved = [...new Set(week.plan_days.filter(d => lovedIds.has(d.id)).map(d => d.meal_name))].slice(0, 3);
  const patterns: { dayOfWeek: number; weeks: number }[] = [];
  for (let dow = 0; dow < 7; dow++) {
    const hardWeeks = history.filter(w => w.plan_days.some(d => {
      if (d.day_of_week !== dow) return false;
      const date = addDaysToDateString(w.week_start, dow);
      const log = outcomes.get(date);
      return d.was_swapped || (date < today && !byDate.has(date))
        || log?.outcome === "skipped" || log?.tags?.includes("scrambled")
        || (d.meal_mode === "cook" && ["ordered_out", "ordered_in", "ate_out", "too_hard"].includes(log?.outcome ?? ""));
    })).length;
    if (hardWeeks >= 2) patterns.push({ dayOfWeek: dow, weeks: hardWeeks });
  }
  return { logged, planned: currentDates.size, breakdown, loved, pattern: patterns[0] ?? null };
}

export type WeekRecap = NonNullable<ReturnType<typeof buildWeekRecap>>;
import { supabase } from "@/integrations/supabase/client";
import { addDaysToDateString } from "@/lib/weekDates";

export interface LoggedDinnerRow {
  plan_day_id: string | null;
  plan_date: string | null;
}

export interface LoggablePlanDay {
  id: string;
  day_of_week: number;
}

/**
 * The single rule for "this dinner is logged": a logged_dinners row (a check-in
 * or a rating, already deduplicated per night) matches the plan day by its id
 * or by its dinner date. Every count in the app goes through this.
 */
export function loggedPlanDayIds(
  weekStart: string | null | undefined,
  days: LoggablePlanDay[],
  rows: LoggedDinnerRow[],
): Set<string> {
  const ids = new Set<string>();
  const dates = new Set<string>();
  for (const row of rows) {
    if (row.plan_day_id) ids.add(row.plan_day_id);
    if (row.plan_date) dates.add(row.plan_date);
  }
  const logged = new Set<string>();
  for (const day of days) {
    if (ids.has(day.id) || (weekStart && dates.has(addDaysToDateString(weekStart, day.day_of_week)))) {
      logged.add(day.id);
    }
  }
  return logged;
}

/** Reads the household's logged dinners. Returns null when the read fails. */
export async function fetchLoggedDinners(householdId: string): Promise<LoggedDinnerRow[] | null> {
  const { data, error } = await supabase
    .from("logged_dinners")
    .select("plan_day_id, plan_date")
    .eq("household_id", householdId)
    .order("plan_date", { ascending: false });
  if (error) return null;
  return (data ?? []) as LoggedDinnerRow[];
}

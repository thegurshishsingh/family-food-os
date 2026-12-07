export type OneTapPlanCase = "upcoming_week" | "week_ran_out";

/** Uses the real local weekday (0=Monday .. 6=Sunday), not the planner's focus day. */
export function getOneTapPlanCase(input: {
  todayDow: number;
  hasCurrentWeekPlan: boolean;
  hasNextWeekPlan: boolean;
  hasAnyPriorPlan: boolean;
}): OneTapPlanCase | null {
  if (!input.hasCurrentWeekPlan) {
    return input.hasAnyPriorPlan ? "week_ran_out" : null;
  }
  return input.todayDow >= 4 && input.todayDow <= 6 && !input.hasNextWeekPlan
    ? "upcoming_week"
    : null;
}
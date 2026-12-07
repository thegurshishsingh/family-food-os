import type { PlanSetupData } from "@/components/planner/WeeklyPlanSetup";

export interface FastFirstPlanInput {
  /** 0=Monday .. 6=Sunday in the user's local timezone. */
  todayDow: number;
  /** Preferred takeout nights per week from onboarding (0..7). */
  takeoutFrequency: number;
  /** Family favourite meal names saved during onboarding. */
  savedMealNames?: string[];
}

// Preferred days for takeout (Fri, Sat, Wed, Sun, Thu, Tue, Mon)
const TAKEOUT_PRIORITY_DAYS = [4, 5, 2, 6, 3, 1, 0];

/**
 * Build sensible defaults for automatic first-plan generation right after onboarding.
 * - Uses smart week logic: full week on Monday, partial week from today on Tue–Sun.
 * - Applies takeout nights from onboarding (never dine-out).
 * - Places one leftover night the day after the biggest cook night when 3+ days are planned.
 * - Includes family favourites from onboarding.
 */
export function buildFastFirstPlanSetup(input: FastFirstPlanInput): {
  setupData: PlanSetupData;
  apiSetup: Record<string, unknown>;
} {
  const todayDow = Math.max(0, Math.min(6, input.todayDow));
  const isPartial = todayDow >= 1;
  const plannedDays = isPartial
    ? Array.from({ length: 7 - todayDow }, (_, i) => todayDow + i)
    : [0, 1, 2, 3, 4, 5, 6];

  const requestedTakeout = Math.max(0, Math.min(7, Math.round(input.takeoutFrequency || 0)));
  // Scale takeout count proportionally for partial weeks, keeping at least 1 cook night when possible
  const maxTakeout = plannedDays.length <= 1 ? 0 : Math.min(requestedTakeout, plannedDays.length - 1);
  const scaledTakeout = isPartial
    ? Math.min(maxTakeout, Math.round((requestedTakeout * plannedDays.length) / 7))
    : maxTakeout;
  const finalTakeoutCount = requestedTakeout > 0 && plannedDays.length >= 2 ? Math.max(1, scaledTakeout) : scaledTakeout;

  const plannedSet = new Set(plannedDays);
  const takeoutDays = TAKEOUT_PRIORITY_DAYS.filter((d) => plannedSet.has(d)).slice(0, finalTakeoutCount).sort((a, b) => a - b);
  const takeoutSet = new Set(takeoutDays);

  // Place 1 leftover night right after a cook night when at least 3 non-takeout days exist
  const cookCandidates = plannedDays.filter((d) => !takeoutSet.has(d));
  const leftoverDays: number[] = [];
  if (cookCandidates.length >= 3) {
    // Pick a mid-week candidate whose previous day is also a cook night
    const consecutivePairs: number[] = [];
    for (let i = 1; i < cookCandidates.length; i++) {
      if (cookCandidates[i] === cookCandidates[i - 1] + 1) {
        consecutivePairs.push(cookCandidates[i]);
      }
    }
    if (consecutivePairs.length > 0) {
      // Prefer Thursday (3) or Wednesday (2) if available, otherwise the middle pair
      const preferred = consecutivePairs.find((d) => d === 3)
        ?? consecutivePairs.find((d) => d === 2)
        ?? consecutivePairs[Math.floor(consecutivePairs.length / 2)];
      leftoverDays.push(preferred);
    }
  }

  const lockedSavedMeals = (input.savedMealNames ?? []).filter((n) => n.trim().length > 0);

  const partialWeek = isPartial
    ? { startDay: todayDow, dayCount: plannedDays.length }
    : undefined;

  const setupData: PlanSetupData = {
    takeoutCount: takeoutDays.length,
    takeoutDays,
    dineOutCount: 0,
    dineOutDays: [],
    leftoverCount: leftoverDays.length,
    leftoverDays,
    specialMeals: [],
    weekIntensity: "normal",
    lockedSavedMeals,
    savedMealDayAssignments: {},
    weekContextTags: [],
    partialWeek,
  };

  const apiSetup: Record<string, unknown> = {
    takeout_days: takeoutDays,
    dine_out_days: [],
    leftover_days: leftoverDays,
    special_meals: [],
    week_intensity: "normal",
    locked_saved_meals: lockedSavedMeals,
    saved_meal_day_assignments: {},
    week_context_tags: [],
    is_replan: false,
  };
  if (partialWeek) {
    apiSetup.partial_week = partialWeek;
  }

  return { setupData, apiSetup };
}

/** Weekend onboarding also prepares the upcoming full week without changing tonight's partial plan. */
export function buildWeekendFollowUpPlanSetup(
  input: FastFirstPlanInput,
): ReturnType<typeof buildFastFirstPlanSetup> | null {
  if (input.todayDow !== 5 && input.todayDow !== 6) return null;
  return buildFastFirstPlanSetup({ ...input, todayDow: 0 });
}

import { DAYS, type MealMode, type PlanDay } from "@/components/planner/types";

export type CheckInAction = "cooked_it" | "leftovers" | "ordered_in" | "ate_out" | "skipped";

export interface MealSnapshot {
  meal_mode: MealMode;
  meal_name: string | null;
  meal_description: string | null;
  cuisine_type: string | null;
  prep_time_minutes: number | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  ingredients: PlanDay["ingredients"];
  instructions: PlanDay["instructions"];
  notes: string | null;
}

export interface ReshuffleDayUpdate {
  dayId: string;
  dayOfWeek: number;
  before: MealSnapshot;
  after: MealSnapshot;
}

export interface CarriedMealDraft {
  meal_name: string;
  meal_description: string | null;
  cuisine_type: string | null;
  prep_time_minutes: number | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  ingredients: PlanDay["ingredients"];
  instructions: PlanDay["instructions"];
  notes: string | null;
}

export interface ReshufflePlan {
  movedMealName: string;
  targetDayOfWeek: number | null;
  updates: ReshuffleDayUpdate[];
  carriedMeal: CarriedMealDraft;
  summary: string;
}

const RESHUFFLE_ACTIONS = new Set<CheckInAction>(["ordered_in", "ate_out", "skipped"]);

export function extractMealSnapshot(day: PlanDay): MealSnapshot {
  return {
    meal_mode: day.meal_mode,
    meal_name: day.meal_name,
    meal_description: day.meal_description,
    cuisine_type: day.cuisine_type,
    prep_time_minutes: day.prep_time_minutes,
    calories: day.calories,
    protein_g: day.protein_g,
    carbs_g: day.carbs_g,
    fat_g: day.fat_g,
    fiber_g: day.fiber_g,
    ingredients: day.ingredients,
    instructions: day.instructions,
    notes: day.notes,
  };
}

function snapshotToCarried(snap: MealSnapshot): CarriedMealDraft {
  return {
    meal_name: snap.meal_name || "Planned meal",
    meal_description: snap.meal_description,
    cuisine_type: snap.cuisine_type,
    prep_time_minutes: snap.prep_time_minutes,
    calories: snap.calories,
    protein_g: snap.protein_g,
    carbs_g: snap.carbs_g,
    fat_g: snap.fat_g,
    fiber_g: snap.fiber_g,
    ingredients: snap.ingredients,
    instructions: snap.instructions,
    notes: snap.notes,
  };
}

function replacementSourceDay(action: CheckInAction): MealSnapshot {
  if (action === "ordered_in") {
    return {
      meal_mode: "takeout",
      meal_name: "Ordered in",
      meal_description: null,
      cuisine_type: null,
      prep_time_minutes: null,
      calories: null,
      protein_g: null,
      carbs_g: null,
      fat_g: null,
      fiber_g: null,
      ingredients: null,
      instructions: null,
      notes: "Moved planned dinner to later in the week.",
    };
  }
  if (action === "ate_out") {
    return {
      meal_mode: "dine_out",
      meal_name: "Ate out",
      meal_description: null,
      cuisine_type: null,
      prep_time_minutes: null,
      calories: null,
      protein_g: null,
      carbs_g: null,
      fat_g: null,
      fiber_g: null,
      ingredients: null,
      instructions: null,
      notes: "Moved planned dinner to later in the week.",
    };
  }
  return {
    meal_mode: "emergency",
    meal_name: "Skipped tonight",
    meal_description: null,
    cuisine_type: null,
    prep_time_minutes: null,
    calories: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    fiber_g: null,
    ingredients: null,
    instructions: null,
    notes: "Moved planned dinner to later in the week.",
  };
}

/**
 * When a planned cook meal was not cooked (Ordered in, Ate out, Skipped),
 * shift it to the next cook night this week and cascade later cook meals along.
 * The last displaced cook meal goes to "Carried to next week".
 * Returns null if the day is not a cook night or the action does not trigger reshuffle.
 */
export function computeReshuffle(
  days: PlanDay[],
  sourceDayId: string,
  action: CheckInAction,
): ReshufflePlan | null {
  if (!RESHUFFLE_ACTIONS.has(action)) return null;

  const sourceDay = days.find((d) => d.id === sourceDayId);
  if (!sourceDay || sourceDay.meal_mode !== "cook" || !sourceDay.meal_name) return null;

  const laterCookDays = days
    .filter((d) => d.day_of_week > sourceDay.day_of_week && d.meal_mode === "cook")
    .sort((a, b) => a.day_of_week - b.day_of_week);

  const sourceSnap = extractMealSnapshot(sourceDay);
  const updates: ReshuffleDayUpdate[] = [
    {
      dayId: sourceDay.id,
      dayOfWeek: sourceDay.day_of_week,
      before: sourceSnap,
      after: replacementSourceDay(action),
    },
  ];

  if (laterCookDays.length === 0) {
    return {
      movedMealName: sourceDay.meal_name,
      targetDayOfWeek: null,
      updates,
      carriedMeal: snapshotToCarried(sourceSnap),
      summary: `${sourceDay.meal_name} moves to next week, nothing wasted.`,
    };
  }

  // Shift source -> laterCookDays[0], laterCookDays[i-1] -> laterCookDays[i]
  let incoming = sourceSnap;
  for (const target of laterCookDays) {
    const targetBefore = extractMealSnapshot(target);
    updates.push({
      dayId: target.id,
      dayOfWeek: target.day_of_week,
      before: targetBefore,
      after: { ...incoming, meal_mode: "cook" },
    });
    incoming = targetBefore;
  }

  const firstTargetDow = laterCookDays[0].day_of_week;
  const targetDayName = DAYS[firstTargetDow];

  return {
    movedMealName: sourceDay.meal_name,
    targetDayOfWeek: firstTargetDow,
    updates,
    carriedMeal: snapshotToCarried(incoming),
    summary: `${sourceDay.meal_name} moves to ${targetDayName}, nothing wasted.`,
  };
}

export function applyReshuffleToDays(days: PlanDay[], plan: ReshufflePlan): PlanDay[] {
  const byId = new Map(plan.updates.map((u) => [u.dayId, u.after]));
  return days.map((d) => {
    const next = byId.get(d.id);
    return next ? { ...d, ...next } : d;
  });
}

export function revertReshuffleOnDays(days: PlanDay[], plan: ReshufflePlan): PlanDay[] {
  const byId = new Map(plan.updates.map((u) => [u.dayId, u.before]));
  return days.map((d) => {
    const prev = byId.get(d.id);
    return prev ? { ...d, ...prev } : d;
  });
}

/** Format a short plain sentence for tomorrow's dinner, if present in the week. */
export function formatTomorrowLine(days: PlanDay[], currentDayOfWeek: number): string | null {
  const tomorrow = days.find((d) => d.day_of_week === currentDayOfWeek + 1);
  if (!tomorrow || !tomorrow.meal_name) return null;
  if (tomorrow.meal_mode === "cook" && tomorrow.prep_time_minutes) {
    return `Tomorrow: ${tomorrow.prep_time_minutes}-min ${tomorrow.meal_name}.`;
  }
  return `Tomorrow: ${tomorrow.meal_name}.`;
}
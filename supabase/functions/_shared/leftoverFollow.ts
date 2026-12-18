// When a cooked dinner is replaced or moved, the leftover nights that depended
// on it must not keep naming a meal that is no longer cooked. Pure rules shared
// by swap-meal, the check-in reshuffle in the browser and the tests.
// Leftover nights buy nothing: groceries come from cook nights only, at
// household servings, exactly as the generator saves them.

import { findLeftoverSource, type LeftoverDay } from "./leftovers.ts";

export const FOLLOW_DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export interface FollowDay extends LeftoverDay {
  id?: string;
  cuisine_type?: string | null;
}

/** What a day holds after the change (a swap keeps the day's mode; a check-in move can change it). */
export type ChangedDay = FollowDay;

export interface LeftoverPatch {
  meal_name: string;
  meal_description: string;
  cuisine_type: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  ingredients: unknown;
  instructions: string[];
  leftover_source_day: number;
}

export interface LeftoverFollowPlan<T extends FollowDay> {
  /** Leftover nights that now reuse the new dinner. */
  follow: Array<{ day: T; patch: LeftoverPatch; notice: string }>;
  /** Leftover nights with nothing left to reuse: each needs a dinner of its own. */
  orphaned: T[];
}

const stripLeftover = (name: string | null | undefined) =>
  (name ?? "").replace(/\bleft[- ]?overs?\b\s*(of|from)?/gi, "").replace(/\s+/g, " ").trim();
const sameMeal = (a: string | null | undefined, b: string | null | undefined) =>
  stripLeftover(a).toLowerCase() === stripLeftover(b).toLowerCase();

/** Only a dinner the family cooks can make extra; takeout, eating out and no-cook nights cannot. */
export function canMakeExtra(day: { meal_mode: string; meal_name?: string | null }): boolean {
  return day.meal_mode === "cook" && stripLeftover(day.meal_name).length > 0;
}

export function leftoverNameFor(mealName: string): string {
  return `Leftover ${stripLeftover(mealName)}`;
}

/** The leftover night rewritten to reuse `source`: same per-serving nutrition and ingredients as the dinner it comes from. */
export function leftoverPatchFor(leftover: FollowDay, source: FollowDay): LeftoverPatch {
  const meal = stripLeftover(source.meal_name);
  return {
    meal_name: leftoverNameFor(meal),
    meal_description: `Leftovers from ${FOLLOW_DAY_NAMES[source.day_of_week] ?? "this week"}'s ${meal}. Nothing to cook tonight.`,
    cuisine_type: source.cuisine_type ?? leftover.cuisine_type ?? null,
    calories: source.calories ?? leftover.calories ?? null,
    protein_g: source.protein_g ?? leftover.protein_g ?? null,
    carbs_g: source.carbs_g ?? leftover.carbs_g ?? null,
    fat_g: source.fat_g ?? leftover.fat_g ?? null,
    fiber_g: source.fiber_g ?? leftover.fiber_g ?? null,
    ingredients: source.ingredients ?? leftover.ingredients ?? null,
    instructions: [`Reheat the ${meal} until hot all the way through.`, "Serve and enjoy. Nothing to cook tonight."],
    leftover_source_day: source.day_of_week,
  };
}

/**
 * Decides what happens to the leftover nights that reused a dinner which just changed.
 * `daysBefore` is the week before the change, `changed` the affected days as they are now.
 * Days in `protectedDays` (past or already logged) are never touched.
 */
export function planLeftoverFollow<T extends FollowDay>(input: {
  daysBefore: T[];
  changed: ChangedDay[];
  protectedDays: number[];
}): LeftoverFollowPlan<T> {
  const plan: LeftoverFollowPlan<T> = { follow: [], orphaned: [] };
  const changedByDay = new Map(input.changed.map((c) => [c.day_of_week, c]));
  const protectedDays = new Set(input.protectedDays);
  for (const day of input.daysBefore) {
    if (day.meal_mode !== "leftovers") continue;
    if (protectedDays.has(day.day_of_week) || changedByDay.has(day.day_of_week)) continue;
    const source = findLeftoverSource(day, input.daysBefore);
    if (!source) continue;
    const now = changedByDay.get(source.day_of_week);
    if (!now) continue;
    // The same dinner is still cooked that night: nothing to fix.
    if (now.meal_mode === "cook" && sameMeal(now.meal_name, source.meal_name)) continue;
    if (canMakeExtra(now)) {
      const patch = leftoverPatchFor(day, now);
      plan.follow.push({
        day,
        patch,
        notice: `${FOLLOW_DAY_NAMES[day.day_of_week]}'s leftovers now come from ${stripLeftover(now.meal_name)}.`,
      });
    } else {
      plan.orphaned.push(day);
    }
  }
  return plan;
}

/** Past days of the plan's week, plus logged days: the ones a change must never touch. */
export function protectedDayIndexes(todayIdx: number, loggedDays: number[]): number[] {
  const out = new Set<number>(loggedDays);
  for (let d = 0; d <= 6; d++) if (d < todayIdx) out.add(d);
  return [...out].sort((a, b) => a - b);
}

export function ownDinnerNotice(dayOfWeek: number, mealName: string): string {
  return `${FOLLOW_DAY_NAMES[dayOfWeek]} is now its own dinner: ${mealName}.`;
}

export function staleLeftoverNotice(dayOfWeek: number): string {
  return `${FOLLOW_DAY_NAMES[dayOfWeek]} still shows leftovers of the dinner you changed. Swap it to pick a new one.`;
}

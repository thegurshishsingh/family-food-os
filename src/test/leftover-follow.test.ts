import { describe, it, expect } from "vitest";
import {
  canMakeExtra,
  planLeftoverFollow,
  protectedDayIndexes,
} from "../../supabase/functions/_shared/leftoverFollow";
import { copyLeftoverSources } from "../../supabase/functions/_shared/leftovers";
import { buildGroceryListFromDays } from "../../supabase/functions/_shared/groceryBuilder";
import { applyReshuffleToDays, computeReshuffle, revertReshuffleOnDays } from "@/lib/reshuffle";
import type { PlanDay } from "@/components/planner/types";

const day = (dow: number, mode: PlanDay["meal_mode"], name: string, extra: Partial<PlanDay> & { leftover_source_day?: number | null } = {}) =>
  ({
    id: `d${dow}`,
    day_of_week: dow,
    meal_mode: mode,
    meal_name: name,
    meal_description: null,
    cuisine_type: null,
    prep_time_minutes: null,
    calories: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    fiber_g: null,
    notes: null,
    takeout_budget: null,
    ingredients: null,
    instructions: null,
    ...extra,
  }) as PlanDay & { leftover_source_day?: number | null };

const bolognese = day(5, "cook", "Hidden Veggie Spaghetti Bolognese", {
  calories: 610, protein_g: 34, carbs_g: 70, fat_g: 18, fiber_g: 9,
  ingredients: [{ name: "ground beef", quantity: "1.5", unit: "lb" }, { name: "spaghetti", quantity: "1", unit: "lb" }],
});
const leftoverNight = day(6, "leftovers", "Leftover Spaghetti Bolognese", {
  calories: 610, protein_g: 34, carbs_g: 70, fat_g: 18, fiber_g: 9,
  ingredients: bolognese.ingredients,
  leftover_source_day: 5,
});
const week = [day(4, "cook", "Sheet Pan Salmon"), bolognese, leftoverNight];

const alfredo = {
  day_of_week: 5,
  meal_mode: "cook",
  meal_name: "Chicken & Zucchini Alfredo Penne",
  cuisine_type: "Italian",
  calories: 540, protein_g: 41, carbs_g: 52, fat_g: 17, fiber_g: 5,
  ingredients: [{ name: "chicken breast", quantity: "1.5", unit: "lb" }, { name: "penne", quantity: "12", unit: "oz" }],
};

describe("leftover nights after their dinner is swapped", () => {
  it("follows the new dinner with matching name, nutrition and grocery quantities", () => {
    const plan = planLeftoverFollow({ daysBefore: week, changed: [alfredo], protectedDays: [] });
    expect(plan.orphaned).toEqual([]);
    expect(plan.follow).toHaveLength(1);
    const { day: target, patch, notice } = plan.follow[0];
    expect(target.day_of_week).toBe(6);
    expect(patch.meal_name).toBe("Leftover Chicken & Zucchini Alfredo Penne");
    expect(patch).toMatchObject({ calories: 540, protein_g: 41, carbs_g: 52, fat_g: 17, fiber_g: 5, leftover_source_day: 5 });
    expect(patch.ingredients).toEqual(alfredo.ingredients);
    expect(patch.meal_description).not.toMatch(/bolognese/i);
    expect(patch.instructions.join(" ")).not.toMatch(/bolognese/i);
    expect(notice).toBe("Sunday's leftovers now come from Chicken & Zucchini Alfredo Penne.");

    // Groceries: the new dinner is bought for both nights (the cook night and its leftover night), and nothing of the old one.
    const after = week.map((d) => (d.day_of_week === 5 ? { ...d, ...alfredo } : d.day_of_week === 6 ? { ...d, ...patch } : d));
    const list = buildGroceryListFromDays(after as any);
    const twoDinners = buildGroceryListFromDays([alfredo, { ...alfredo, day_of_week: 4 }] as any);
    expect(list).toEqual(twoDinners);
    expect(list.map((g) => g.item_name.toLowerCase())).not.toContain("ground beef");
  });

  it("finds the dependent night by name when no source link was saved", () => {
    const unlinked = week.map((d) => (d.day_of_week === 6 ? { ...d, leftover_source_day: null } : d));
    const plan = planLeftoverFollow({ daysBefore: unlinked, changed: [alfredo], protectedDays: [] });
    expect(plan.follow.map((f) => f.patch.meal_name)).toEqual(["Leftover Chicken & Zucchini Alfredo Penne"]);
  });

  it("never changes a logged or past leftover night", () => {
    const logged = planLeftoverFollow({ daysBefore: week, changed: [alfredo], protectedDays: [6] });
    expect(logged.follow).toEqual([]);
    expect(logged.orphaned).toEqual([]);
    // Today is Sunday of the next week: every day of this plan is in the past.
    expect(protectedDayIndexes(13, [])).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(protectedDayIndexes(5, [6])).toEqual([0, 1, 2, 3, 4, 6]);
    expect(protectedDayIndexes(-2, [])).toEqual([]);
  });

  it("leaves leftovers of other dinners and the rest of the week alone", () => {
    const other = [...week, day(3, "leftovers", "Leftover Sheet Pan Salmon", { leftover_source_day: 4 })];
    const plan = planLeftoverFollow({ daysBefore: other, changed: [alfredo], protectedDays: [] });
    expect(plan.follow.map((f) => f.day.day_of_week)).toEqual([6]);
  });

  it("makes the dependent night its own dinner when the new meal is takeout", () => {
    const takeout = { day_of_week: 5, meal_mode: "takeout", meal_name: "Ordered in" };
    expect(canMakeExtra(takeout)).toBe(false);
    expect(canMakeExtra({ meal_mode: "dine_out", meal_name: "Ate out" })).toBe(false);
    expect(canMakeExtra({ meal_mode: "emergency", meal_name: "Skipped tonight" })).toBe(false);
    const plan = planLeftoverFollow({ daysBefore: week, changed: [takeout], protectedDays: [] });
    expect(plan.follow).toEqual([]);
    expect(plan.orphaned.map((d) => d.day_of_week)).toEqual([6]);
  });
});

describe("leftover nights after a check-in moves a dinner", () => {
  it("reports the leftover night as needing its own dinner when the meal moves to next week", () => {
    const plan = computeReshuffle(week, "d5", "ordered_in", [4])!;
    expect(plan.orphanedLeftoverDayIds).toEqual(["d6"]);
    expect(plan.updates.map((u) => u.dayId)).toEqual(["d5"]);
  });

  it("does not touch a logged leftover night", () => {
    const plan = computeReshuffle(week, "d5", "ordered_in", [4, 6])!;
    expect(plan.orphanedLeftoverDayIds ?? []).toEqual([]);
    expect(plan.updates.map((u) => u.dayId)).toEqual(["d5"]);
  });

  it("points later leftovers at the dinner now cooked that night, and Undo restores them", () => {
    const days = [
      day(1, "cook", "Beef Tacos", { calories: 500 }),
      day(3, "cook", "Chicken Curry", { calories: 620 }),
      day(4, "leftovers", "Leftover Chicken Curry", { calories: 620 }),
    ];
    const plan = computeReshuffle(days, "d1", "skipped")!;
    const moved = applyReshuffleToDays(days, plan);
    expect(moved.find((d) => d.id === "d3")!.meal_name).toBe("Beef Tacos");
    expect(moved.find((d) => d.id === "d4")).toMatchObject({ meal_name: "Leftover Beef Tacos", meal_mode: "leftovers", calories: 500 });
    expect(plan.summary).toContain("Friday's leftovers now come from Beef Tacos.");
    expect(revertReshuffleOnDays(moved, plan)).toEqual(days);
  });
});

describe("leftover names in a regenerated week", () => {
  it("renames a leftover night that names a dinner no longer in the week", () => {
    const kept = [{ day_of_week: 2, meal_mode: "cook", meal_name: "Turkey Chili", calories: 480 }];
    const fresh = [{ day_of_week: 3, meal_mode: "leftovers", meal_name: "Leftover Spaghetti Bolognese" }];
    expect(copyLeftoverSources(fresh, kept)[0]).toMatchObject({ meal_name: "Leftover Turkey Chili", calories: 480, leftover_source_day: 2 });
  });

  it("names every leftover night after the dinner it reuses, never an invented name", () => {
    const cooked = { day_of_week: 0, meal_mode: "cook", meal_name: "Hidden Veggie Spaghetti Bolognese" };
    const out = copyLeftoverSources([
      cooked,
      { day_of_week: 1, meal_mode: "leftovers", meal_name: "Leftover Spaghetti Bolognese" },
      { day_of_week: 2, meal_mode: "leftovers", meal_name: "Fridge clean-out night" },
    ]);
    expect(out.map((d) => d.meal_name)).toEqual(["Hidden Veggie Spaghetti Bolognese", "Leftover Hidden Veggie Spaghetti Bolognese", "Leftover Hidden Veggie Spaghetti Bolognese"]);
  });
});

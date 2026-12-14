import { beforeEach, describe, expect, it } from "vitest";
import {
  actionFromCheckIn,
  canRevertReshuffle,
  clearStoredReshuffle,
  followUpFromCheckIn,
  loadStoredReshuffle,
  mealRatingLabel,
  saveStoredReshuffle,
} from "@/lib/checkInChange";
import { applyReshuffleToDays, computeReshuffle, revertReshuffleOnDays } from "@/lib/reshuffle";
import { deriveCheckInOutcome } from "@/lib/checkInOutcome";
import type { PlanDay } from "@/components/planner/types";

const day = (i: number, name: string, mode: PlanDay["meal_mode"] = "cook") =>
  ({ id: `d${i}`, plan_id: "p", day_of_week: i, meal_mode: mode, meal_name: name } as unknown as PlanDay);

const week = () => [day(0, "Chicken"), day(1, "Pasta"), day(2, "Takeout", "takeout"), day(3, "Chili")];

describe("changing a check-in", () => {
  beforeEach(() => localStorage.clear());

  it("reads back each of the five answers from the saved row", () => {
    expect(actionFromCheckIn(["cooked_it"])).toBe("cooked_it");
    expect(actionFromCheckIn(["leftovers"])).toBe("leftovers");
    expect(actionFromCheckIn(["ordered_in"])).toBe("ordered_in");
    expect(actionFromCheckIn(["ate_out"])).toBe("ate_out");
    expect(actionFromCheckIn(["skipped"])).toBe("skipped");
    expect(actionFromCheckIn([], "cooked_fine")).toBe("cooked_it");
    expect(actionFromCheckIn([], null)).toBeNull();
  });

  it("keeps the cooked follow-up available until one is given", () => {
    expect(followUpFromCheckIn(["cooked_it"])).toBeNull();
    expect(followUpFromCheckIn(["cooked_it", "everyone_liked"])).toBe("loved");
    expect(followUpFromCheckIn(["cooked_it", "too_much_work"])).toBe("too_hard");
  });

  it("recomputes the outcome when the answer changes", () => {
    expect(deriveCheckInOutcome(["ordered_in"], null)).toBe("ordered_out");
    expect(deriveCheckInOutcome(["cooked_it"], "fine")).toBe("cooked_fine");
  });

  it("undoes the reshuffle when the answer becomes cooked it", () => {
    const days = week();
    const plan = computeReshuffle(days, "d0", "ordered_in")!;
    const moved = applyReshuffleToDays(days, plan);
    expect(moved[1].meal_name).toBe("Chicken");
    saveStoredReshuffle("d0", { plan, carriedMealId: "c1" });

    const stored = loadStoredReshuffle("d0")!;
    expect(stored.carriedMealId).toBe("c1");
    expect(canRevertReshuffle(moved, stored.plan)).toBe(true);
    expect(revertReshuffleOnDays(moved, stored.plan).map((d) => d.meal_name)).toEqual(
      days.map((d) => d.meal_name),
    );
    clearStoredReshuffle("d0");
    expect(loadStoredReshuffle("d0")).toBeNull();
  });

  it("does not undo a reshuffle once a moved night has been changed by hand", () => {
    const days = week();
    const plan = computeReshuffle(days, "d0", "skipped")!;
    const moved = applyReshuffleToDays(days, plan).map((d) => (d.id === "d1" ? { ...d, meal_name: "Swapped soup" } : d));
    expect(canRevertReshuffle(moved, plan)).toBe(false);
  });

  it("never labels a missing rating as okay", () => {
    expect(mealRatingLabel(null)).toBe("Cooked");
    expect(mealRatingLabel("something_else")).toBe("Cooked");
    expect(mealRatingLabel("okay")).toBe("Okay");
    expect(mealRatingLabel("loved")).toBe("Loved it");
  });
});

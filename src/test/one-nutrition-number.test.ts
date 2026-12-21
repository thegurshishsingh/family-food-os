import { describe, expect, it } from "vitest";
import { resolvePerServingMacros, sumPerServingMacros } from "@/lib/nutrition";
import { copyLeftoverSources, findLeftoverSource, type LeftoverDay } from "../../supabase/functions/_shared/leftovers";

const chili = { calories: 796, protein_g: 33.4, carbs_g: 97, fat_g: 30, fiber_g: 18 };

describe("one nutrition number per meal", () => {
  it("shows the stored per-serving value on every screen, whatever the household size", () => {
    const planner = resolvePerServingMacros(chili, [], 3);
    const recipe = resolvePerServingMacros(planner, [], 3);
    const history = resolvePerServingMacros(chili, [], 3);
    for (const shown of [planner, recipe, history]) {
      expect(shown.calories).toBe(796);
      expect(shown.protein_g).toBe(33.4);
    }
  });

  it("totals a week from the same per-serving numbers, never multiplied by household size", () => {
    const week = Array.from({ length: 7 }, () => resolvePerServingMacros(chili, [], 3));
    const totals = sumPerServingMacros(week);
    expect(totals.calories).toBe(5572);
    expect(totals.protein_g).toBe(233.8);
  });

  it("ignores missing values in weekly totals", () => {
    expect(sumPerServingMacros([chili, { calories: null, protein_g: null }, null]).protein_g).toBe(33.4);
  });
});

describe("leftover nights reuse their source meal", () => {
  const bolognese: LeftoverDay = {
    day_of_week: 0, meal_mode: "cook", meal_name: "Spaghetti Bolognese",
    calories: 446, protein_g: 38.2, carbs_g: 40, fat_g: 14, fiber_g: 5,
    ingredients: [{ name: "Ground beef", quantity: "1", unit: "lb" }],
  };
  const tacos: LeftoverDay = { day_of_week: 1, meal_mode: "cook", meal_name: "Tacos", calories: 714, protein_g: 77.8, ingredients: [{ name: "Tortillas" }] };
  const leftover: LeftoverDay = {
    day_of_week: 3, meal_mode: "leftovers", meal_name: "Leftover Spaghetti Bolognese",
    calories: 620, protein_g: 38, ingredients: [{ name: "Leftover bolognese" }],
  };

  it("copies per-serving nutrition and ingredients from the named dinner, not the nearest one", () => {
    const [, , result] = copyLeftoverSources([bolognese, tacos, leftover]);
    expect(result.calories).toBe(446);
    expect(result.protein_g).toBe(38.2);
    expect(result.ingredients).toEqual(bolognese.ingredients);
    expect(result.leftover_source_day).toBe(0);
  });

  it("finds a source among kept days when only the rest of the week is replaced", () => {
    const [result] = copyLeftoverSources([leftover], [bolognese, tacos]);
    expect(result.calories).toBe(446);
  });

  it("falls back to the nearest earlier cook night and leaves cook nights untouched", () => {
    const unnamed = { ...leftover, meal_name: "Leftovers" };
    expect(findLeftoverSource(unnamed, [bolognese, tacos])?.meal_name).toBe("Tacos");
    const out = copyLeftoverSources([bolognese, tacos, unnamed]);
    expect(out[0]).toBe(bolognese);
    expect(out[1]).toEqual({ ...tacos, notes: "Makes extra for Thursday's leftovers." });
  });

  it("keeps the leftover night as it is when no dinner was cooked that week", () => {
    expect(copyLeftoverSources([leftover])[0]).toBe(leftover);
  });
});

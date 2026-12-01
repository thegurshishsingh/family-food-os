import { describe, expect, it } from "vitest";
import { computeMacrosFromIngredients, resolvePerServingMacros, scaleIngredientQuantity } from "@/lib/nutrition";

// Actual ingredient quantities and stored macros from The Singhs' Dec 7 Monday meal.
const ingredients = [
  { name: "Chicken Breast", quantity: "6", unit: "oz" },
  { name: "Fettuccine Pasta", quantity: "2", unit: "oz" },
  { name: "Heavy Cream", quantity: "0.25", unit: "cup" },
  { name: "Parmesan Cheese, grated", quantity: "0.25", unit: "cup" },
  { name: "Butter", quantity: "1.5", unit: "tbsp" },
  { name: "Garlic", quantity: "2", unit: "cloves" },
  { name: "Steamed Broccoli Florets (toddler friendly)", quantity: "1", unit: "cup" },
];
const stored = { calories: 435, protein_g: 33.4, carbs_g: 14, fat_g: 27, fiber_g: 2 };

describe("existing plan per-serving nutrition", () => {
  it("preserves 435 calories and 33.4g protein instead of dividing by three household members", () => {
    expect(computeMacrosFromIngredients(ingredients, 3).calories).toBe(290);
    expect(resolvePerServingMacros(stored, ingredients, 3)).toEqual(stored);
  });

  it("does not change per-serving nutrition when ingredients are rescaled for display", () => {
    const original = structuredClone(ingredients);
    const displayIngredients = ingredients.map(i => ({ ...i, quantity: scaleIngredientQuantity(i.quantity, 2) }));
    expect(displayIngredients[0].quantity).toBe("12");
    expect(resolvePerServingMacros(stored, displayIngredients, 6)).toEqual(stored);
    expect(ingredients).toEqual(original);
  });

  it("retains saved per-serving nutrition even when no ingredients are available", () => {
    expect(resolvePerServingMacros(stored, [], 3)).toEqual(stored);
  });
});

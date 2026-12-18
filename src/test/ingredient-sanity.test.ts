import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cleanGroceryQuantity,
  countMalformedIngredients,
  isCleanGroceryRow,
  isCleanIngredient,
  isMalformedIngredient,
  sanitizeGroceryRow,
  sanitizeIngredient,
  sanitizeIngredients,
} from "../../supabase/functions/_shared/ingredientSanity";
import { buildGroceryListFromDays } from "../../supabase/functions/_shared/groceryBuilder";

// Exactly what the AI returned for the plan saved on 2026-12-18 05:47 UTC.
const BAD_PLAN_DAY = [
  { name: "Tofu (Extra Firm)Base,quantity:", quantity: "14Base,unit:" },
  { name: "Greek YogurtBase,quantity:", quantity: "0.25Base,unit:" },
  { name: "Fresh GingerBase", unit: "tspBase", quantity: "1Base" },
  { name: "Canned Chickpeas", unit: "oz", quantity: "15Base" },
  { name: "Olive Oil", unit: "tbsp", quantity: "1.5Base" },
  { name: "Coconut Milk (Full Fat)Base", unit: "cupBase", quantity: "0.5Base" },
];

describe("ingredient check", () => {
  it("accepts ordinary ingredients", () => {
    for (const ingredient of [
      { name: "Paneer", unit: "oz", quantity: "7" },
      { name: "Red Onion", unit: "medium", quantity: "0.5" },
      { name: "Chicken thighs (bone-in, skin-on)", unit: "lb", quantity: "1 1/2" },
      { name: "Trader Joe's Naan", unit: "pieces", quantity: 2 },
      { name: "McCormick Taco Seasoning", unit: "tbsp", quantity: "½" },
      { name: "Salt", unit: "", quantity: "to taste" },
      { name: "Lentil Pasta", unit: "oz (dry)", quantity: "3" },
      { name: "Garlic", quantity: "2-3", unit: "cloves" },
    ]) expect(isCleanIngredient(ingredient), JSON.stringify(ingredient)).toBe(true);
  });

  it("rejects the exact junk from the corrupted plan", () => {
    for (const ingredient of BAD_PLAN_DAY) expect(isCleanIngredient(ingredient), ingredient.name).toBe(false);
    expect(countMalformedIngredients([{ ingredients: BAD_PLAN_DAY }])).toBe(4);
  });

  it("rejects braces, quotes, trailing colons and absurd amounts", () => {
    for (const ingredient of [
      { name: '{"name": "Rice"', quantity: "1" },
      { name: "Rice:", quantity: "1" },
      { name: 'Rice"', quantity: "1" },
      { name: "Rice", quantity: "1}" },
      { name: "Rice", quantity: "2", unit: "cup:" },
      { name: "Mozzarella Cheese", unit: "g", quantity: "255850" },
      { name: "", quantity: "1" },
      null,
    ]) expect(isCleanIngredient(ingredient as never), JSON.stringify(ingredient)).toBe(false);
  });

  it("cleans what can be cleaned safely", () => {
    expect(sanitizeIngredient(BAD_PLAN_DAY[1])).toEqual({
      ingredient: { name: "Greek Yogurt", quantity: "0.25", unit: "" },
      status: "cleaned",
    });
    expect(sanitizeIngredient(BAD_PLAN_DAY[2]).ingredient).toEqual({ name: "Fresh Ginger", quantity: "1", unit: "tsp" });
    expect(sanitizeIngredient(BAD_PLAN_DAY[3]).ingredient).toEqual({ name: "Canned Chickpeas", quantity: "15", unit: "oz" });
    expect(sanitizeIngredient(BAD_PLAN_DAY[4]).ingredient).toEqual({ name: "Olive Oil", quantity: "1.5", unit: "tbsp" });
    expect(sanitizeIngredient(BAD_PLAN_DAY[5]).ingredient).toEqual({ name: "Coconut Milk (Full Fat)", quantity: "0.5", unit: "cup" });
    expect(sanitizeIngredient(BAD_PLAN_DAY[0]).ingredient).toEqual({ name: "Tofu (Extra Firm)", quantity: "14", unit: "" });
    // From an earlier swap: the model glued a note onto the amount.
    expect(sanitizeIngredient({ name: "parmesan cheese, grated", unit: "tbsp", quantity: "2Targeting: 2" }).ingredient)
      .toEqual({ name: "parmesan cheese, grated", unit: "tbsp", quantity: "2" });
    expect(sanitizeIngredient({ name: "Olive oil", unit: "tbsp", quantity: "1,5" }).ingredient?.quantity).toBe("1.5");
  });

  it("drops what cannot be cleaned and reports it", () => {
    const report = { cleaned: 0, dropped: 0, examples: [] as string[] };
    const kept = sanitizeIngredients([
      { name: '{"quantity":', quantity: "1" },
      { name: ":", quantity: "1" },
      { quantity: "2" },
      { name: "Paneer", unit: "oz", quantity: "7" },
      { name: "LemonBase,quantity:", quantity: "1Base,unit:" },
    ] as never[], report);
    expect(kept).toEqual([
      { name: "Paneer", unit: "oz", quantity: "7" },
      { name: "Lemon", quantity: "1", unit: "" },
    ]);
    expect(report).toMatchObject({ cleaned: 1, dropped: 3 });
  });

  it("only broken structure asks for a new generation, not a stray word after a number", () => {
    expect(isMalformedIngredient({ name: "Greek YogurtBase,quantity:", quantity: "0.25Base,unit:" })).toBe(true);
    expect(isMalformedIngredient({ name: "breadcrumbs", unit: "cup", quantity: "0.25Targeting: 25" })).toBe(true);
    expect(isMalformedIngredient({ name: "Sweet Potato", unit: "piece", quantity: "1Large" })).toBe(false);
    expect(isMalformedIngredient({ name: "Paneer", unit: "oz", quantity: "7" })).toBe(false);
  });
});

describe("grocery rows", () => {
  it("rejects and repairs the exact saved rows", () => {
    const rows: Array<[string, string, string, string]> = [
      ["Greek YogurtBase,quantity:", "0.25Base,unit:", "Greek Yogurt", "0.25"],
      ["Fresh GingerBase", "1Base tspBase", "Fresh Ginger", "1 tsp"],
      ["Canned Chickpeas", "15Base oz", "Canned Chickpeas", "15 oz"],
      ["Olive Oil", "1.5Base tbsp", "Olive Oil", "1.5 tbsp"],
      ["Coconut Milk (Full Fat)Base", "0.5Base cupBase", "Coconut Milk (Full Fat)", "0.5 cup"],
      ["parmesan cheese, grated", "2Targeting: 2 tbsp", "parmesan cheese, grated", "2 tbsp"],
      ["Breadcrumbs", "1 small canister + 0.25 targeting: 25 cup", "Breadcrumbs", "1 small canister + 0.25 cup"],
    ];
    for (const [item_name, quantity, cleanName, cleanQuantity] of rows) {
      expect(isCleanGroceryRow({ item_name, quantity }), item_name).toBe(false);
      expect(sanitizeGroceryRow({ item_name, quantity })).toEqual({ item_name: cleanName, quantity: cleanQuantity });
    }
  });

  it("keeps ordinary rows untouched", () => {
    for (const row of [
      { item_name: "Baby Spinach", quantity: "5 oz" },
      { item_name: "Red Onion", quantity: "½" },
      { item_name: "Canned Black Beans", quantity: "1 can (15 oz)" },
      { item_name: "Garlic", quantity: "2 cloves + 1 tbsp" },
      { item_name: "Fish Sauce", quantity: null },
    ]) expect(sanitizeGroceryRow(row)).toBe(row);
    expect(cleanGroceryQuantity("8 oz bag ⚖️")).toBe("8 oz bag");
  });

  it("a grocery list built from the corrupted meals contains no junk", () => {
    const list = buildGroceryListFromDays([{ meal_mode: "cook", ingredients: BAD_PLAN_DAY as never }]);
    expect(list.map((row) => `${row.item_name}|${row.quantity}`).sort()).toEqual([
      "Canned Chickpeas|15 oz",
      "Coconut Milk (Full Fat)|½ cup",
      "Fresh Ginger|1 tsp",
      "Greek Yogurt|¼",
      "Olive Oil|1 ½ tbsp",
      "Tofu (Extra Firm)|14",
    ]);
    for (const row of list) expect(isCleanGroceryRow(row)).toBe(true);
  });
});

describe("where the check runs", () => {
  it("plan generation retries once, then cleans before saving", () => {
    const source = readFileSync("supabase/functions/generate-meal-plan/index.ts", "utf8");
    expect(source).toContain("countMalformedIngredients(parsedPlan?.days)");
    expect(source).toContain("if (attempt >= 2)");
    expect(source.indexOf("sanitizeIngredients(d.ingredients, sanityReport)"))
      .toBeLessThan(source.indexOf('from("plan_days").insert(dayInserts)'));
  });

  it("swaps check suggestions, custom recipes, the saved meal and its grocery rows", () => {
    const source = readFileSync("supabase/functions/swap-meal/index.ts", "utf8");
    expect(source).toContain("mealToSave.ingredients = sanitizeIngredients(mealToSave.ingredients)");
    expect(source).toContain("built.ingredients = sanitizeIngredients(built.ingredients)");
    expect(source).toContain("sanitizeGroceryRow({");
    expect(source).toContain("cleanGroceryQuantity(mergedQty || existing.quantity)");
  });
});

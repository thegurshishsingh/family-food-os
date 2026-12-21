import { describe, expect, it } from "vitest";
import { copyLeftoverSources, settleLeftoverNights, makesExtraNote } from "../../supabase/functions/_shared/leftovers";
import { buildGroceryListFromDays } from "../../supabase/functions/_shared/groceryBuilder";
import { isStarchBased, nutritionProblems, settleNutrition } from "../../supabase/functions/_shared/nutritionSanity";
import { cleanMealDescription, cleanMealName, cleanMealText } from "../../supabase/functions/_shared/mealText";
import { averageCaloriesPerServing, resolvePerServingMacros, sumPerServingMacros } from "@/lib/nutrition";

describe("fix 5: leftover nights come from an earlier cook night", () => {
  const tacos = { day_of_week: 1, meal_mode: "cook", meal_name: "Mild Beef & Smashed Pinto Bean Soft Tacos", cuisine_type: "Mexican", calories: 600, protein_g: 35, carbs_g: 37.4, fat_g: 29, ingredients: [{ name: "Ground beef", quantity: "1", unit: "lb" }, { name: "Tortillas", quantity: "8", unit: "" }] };
  const rice = { day_of_week: 2, meal_mode: "cook", meal_name: "Chicken & Veggie Fried Rice", cuisine_type: "Asian", calories: 480, protein_g: 30, carbs_g: 55, fat_g: 14, ingredients: [{ name: "Rice", quantity: "2", unit: "cup" }] };
  const remix = { day_of_week: 3, meal_mode: "leftovers", meal_name: "Taco Night Remix (Leftovers)", meal_description: "using the protein from Tuesday", calories: 480, protein_g: 30, ingredients: [{ name: "Cheese", quantity: "1", unit: "cup" }] };

  it("follows the model's pointer to Tuesday and derives the whole row from it", () => {
    const week = copyLeftoverSources(settleLeftoverNights([tacos, rice, { ...remix, leftover_source_day: 1 }] as any[]));
    const thursday = week[2] as any;
    expect(thursday.meal_name).toBe("Leftover Mild Beef & Smashed Pinto Bean Soft Tacos");
    expect(thursday.meal_description).toBe("Leftovers from Tuesday's Mild Beef & Smashed Pinto Bean Soft Tacos.");
    expect(thursday).toMatchObject({ leftover_source_day: 1, cuisine_type: "Mexican", calories: 600, protein_g: 35, prep_time_minutes: 10 });
    expect(thursday.ingredients).toEqual(tacos.ingredients);
    expect((week[0] as any).notes).toBe("Makes extra for Thursday's leftovers.");
  });
  it("uses the nearest earlier cook night when the pointer is missing or points forward", () => {
    const week = settleLeftoverNights([tacos, rice, { ...remix, leftover_source_day: 5 }] as any[]);
    expect(week[2].leftover_source_day).toBe(2);
  });
  it("turns a leftover night with no earlier cook night into a cook night", () => {
    const [monday] = settleLeftoverNights([{ ...remix, day_of_week: 0, meal_name: "Leftover Chili" }, tacos] as any[]);
    expect(monday).toMatchObject({ meal_mode: "cook", meal_name: "Chili", leftover_source_day: null });
  });
  it("buys the source dinner for the extra night", () => {
    const week = copyLeftoverSources(settleLeftoverNights([tacos, rice, { ...remix, leftover_source_day: 1 }] as any[]));
    const groceries = buildGroceryListFromDays(week as any[]);
    const qty = (name: string) => groceries.find((g) => g.item_name.toLowerCase().includes(name))?.quantity;
    expect(qty("beef")).toBe("2 lbs");
    expect(qty("tortilla")).toBe("16");
    expect(qty("rice")).toBe("2 cups");
    expect(makesExtraNote([3, 4])).toBe("Makes extra for Thursday's and Friday's leftovers.");
  });
});

describe("fix 6: nutrition that cannot be right is not saved", () => {
  const tortellini = { meal_mode: "cook", meal_name: "One-Pot Turkey & Zucchini Tortellini" };
  const bad = { calories: 769, protein_g: 63.2, carbs_g: 11.8, fat_g: 51.1 };
  it("rejects a pasta dish with 11.8 g carbs", () => {
    expect(nutritionProblems(tortellini, bad)).toEqual(["starch dish with 11.8 g carbs"]);
  });
  it("falls back to the model's own numbers when they pass, else saves nothing", () => {
    const good = { calories: 560, protein_g: 34, carbs_g: 52, fat_g: 23 };
    expect(settleNutrition(tortellini, bad, good).macros).toEqual(good);
    expect(settleNutrition(tortellini, bad, bad).macros).toEqual({ calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null });
  });
  it("checks the calorie range and the 20% macro match", () => {
    expect(nutritionProblems({ meal_mode: "cook", meal_name: "Grilled Chicken Salad" }, { calories: 200, protein_g: 30, carbs_g: 8, fat_g: 5 })).toHaveLength(1);
    expect(nutritionProblems({ meal_mode: "cook", meal_name: "Grilled Chicken Salad" }, { calories: 600, protein_g: 30, carbs_g: 20, fat_g: 10 })).toHaveLength(1);
    expect(nutritionProblems({ meal_mode: "cook", meal_name: "Grilled Chicken Salad" }, { calories: 420, protein_g: 40, carbs_g: 20, fat_g: 20 })).toEqual([]);
  });
  it("does not treat cauliflower rice, rice vinegar, breadcrumbs or taco seasoning as starch", () => {
    for (const name of ["Chicken with Cauliflower Rice", "Rice Vinegar Cucumber Salad", "Breadcrumb-Crusted Cod", "Taco Seasoning Chicken Salad"]) expect(isStarchBased(name)).toBe(false);
    for (const name of ["Beef Tacos", "Lemony Orzo", "Sheet-Pan Potatoes", "Fried Rice"]) expect(isStarchBased(name)).toBe(true);
  });
});

describe("fix 7: takeout and eat-out nights carry no nutrition", () => {
  const takeout = { meal_mode: "takeout", meal_name: "Family Choice Takeout", calories: 600, protein_g: 25 };
  it("is stored empty", () => {
    expect(settleNutrition(takeout, takeout, takeout).macros.calories).toBeNull();
    expect(settleNutrition({ ...takeout, meal_mode: "dine_out" }, takeout, takeout).macros.protein_g).toBeNull();
  });
  it("is hidden and left out of totals and averages, even for rows saved before the fix", () => {
    expect(resolvePerServingMacros(takeout, [], 4).calories).toBe(0);
    const week = [{ meal_mode: "cook", calories: 500 }, { meal_mode: "cook", calories: 700 }, takeout];
    expect(sumPerServingMacros(week).calories).toBe(1200);
    expect(averageCaloriesPerServing(week)).toBe(600);
  });
});

describe("fix 8: plain names and descriptions", () => {
  it("strips audience labels from names", () => {
    expect(cleanMealName("Toddler-Friendly Chicken & Veggie Fried Rice")).toBe("Chicken & Veggie Fried Rice");
    expect(cleanMealName("Kid-Friendly Easy Beef Tacos")).toBe("Beef Tacos");
    expect(cleanMealName("Family-Friendly Baked Ziti")).toBe("Baked Ziti");
    expect(cleanMealName("Taco Night Remix")).toBe("Taco Night");
    expect(cleanMealName("Roasted Salmon with Lemony Orzo")).toBe("Roasted Salmon with Lemony Orzo");
  });
  it("keeps one sentence, without minutes or jargon, within 120 characters", () => {
    const out = cleanMealDescription("A comforting, 15-minute re-entry meal. The ground turkey and zucchini are finely diced for toddler safety and texture.");
    expect(out).toBe("A comforting meal.");
    expect(cleanMealDescription("Crispy tofu with broccoli, ready in 20 minutes.")).toBe("Crispy tofu with broccoli.");
    const long = cleanMealDescription("Tender chicken thighs roasted with lemon, garlic, potatoes, carrots, red onion, fresh thyme, olives and a splash of white wine until golden and sticky");
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith(".")).toBe(true);
  });
  it("leaves takeout names as written", () => {
    expect(cleanMealText({ meal_mode: "takeout", meal_name: "Family Choice Takeout", meal_description: "Order in." }).meal_name).toBe("Family Choice Takeout");
  });
});

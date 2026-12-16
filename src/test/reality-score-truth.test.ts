import { describe, it, expect } from "vitest";
import { computeRealityScore } from "../../supabase/functions/_shared/realityScore";
import { findSharedBase, mainBasesOf, reconcileReuseClaim } from "../../supabase/functions/_shared/mealBase";
import { countCuisineNights, renderInsightsForUser, type LearningInsights } from "../../supabase/functions/_shared/learningModel";

const ing = (...names: string[]) => names.map((name) => ({ name }));
const cook = (day_of_week: number, meal_name: string, ingredients: { name: string }[], cuisine_type = "American") => ({
  day_of_week, meal_mode: "cook" as const, meal_name, ingredients, cuisine_type, prep_time_minutes: 20, calories: 500,
});
const household = { num_adults: 2, num_children: 1 };

const insights = (over: Partial<LearningInsights> = {}): LearningInsights => ({
  cuisinesLoved: [], cuisinesAvoided: [], proteinsLoved: [], proteinsAvoided: [], dayPatterns: [],
  cookThroughRate: null, swapRate: 0, effortOverloadRate: 0, prepToleranceDrift: null, recommendedMaxPrep: null,
  hardExcludeMeals: [], softAvoidMeals: [], lovedMeals: [], okayOnlyMeals: [],
  takeoutFidelity: { overallSuggestedRate: null, sampleSize: 0, perDay: [], keepers: [], misses: [], alternativeChoices: [] },
  totalFeedback: 0, totalCheckins: 0, ...over,
});

describe("Reality Score only claims a shared base that is real, and names it", () => {
  const bolognese = cook(0, "Spaghetti Bolognese", ing("ground beef", "spaghetti", "marinara sauce"), "Italian");
  const tacos = cook(1, "Weeknight Tacos", ing("ground beef", "taco shells", "cheddar"), "Mexican");

  it("names ground beef when bolognese and tacos share it", () => {
    expect(findSharedBase([bolognese, tacos])).toEqual({ base: "ground beef", count: 2 });
    expect(computeRealityScore({ days: [bolognese, tacos], household }).message)
      .toContain("reuses ground beef across 2 cook nights");
  });

  it("makes no shared-base claim for bolognese and chicken tacos", () => {
    const chickenTacos = cook(1, "Chicken Tacos", ing("chicken thighs", "taco shells"), "Mexican");
    expect(findSharedBase([bolognese, chickenTacos])).toBeNull();
    expect(computeRealityScore({ days: [bolognese, chickenTacos], household }).message).not.toContain("reuses");
  });

  it("names pasta when two pasta nights share it", () => {
    const alfredo = cook(2, "Creamy Tuscan Penne", ing("penne", "cream", "spinach"), "Italian");
    expect(findSharedBase([cook(0, "Spaghetti Aglio e Olio", ing("spaghetti", "garlic")), alfredo]))
      .toEqual({ base: "pasta", count: 2 });
  });

  it("does not treat chicken stock or a sauce as the meal's base", () => {
    const risotto = cook(0, "Mushroom Risotto", ing("arborio rice", "chicken stock", "mushrooms"));
    const soup = cook(1, "Lentil Soup", ing("lentils", "chicken broth", "carrots"));
    expect(mainBasesOf(risotto).protein).toBeNull();
    expect(findSharedBase([risotto, soup])).toBeNull();
    expect(mainBasesOf(cook(2, "Meatball Subs", ing("meatballs", "pasta sauce"))).starch).toBeNull();
  });

  it("ignores leftover and takeout nights when judging shared bases", () => {
    const days = [bolognese, { day_of_week: 1, meal_mode: "leftovers" as const, meal_name: "Leftover Spaghetti Bolognese", ingredients: bolognese.ingredients }];
    expect(computeRealityScore({ days, household }).message).not.toContain("reuses");
  });

  it("corrects or drops a saved claim once a swap makes it untrue", () => {
    const saved = "Solid balance — 6 cook nights, averaging ~17 min of prep on cook nights. It reuses ground beef across 2 cook nights.";
    expect(reconcileReuseClaim(saved, [bolognese, tacos])).toBe(saved);
    expect(reconcileReuseClaim(saved, [bolognese, cook(1, "Chicken Tacos", ing("chicken"))]))
      .toBe("Solid balance — 6 cook nights, averaging ~17 min of prep on cook nights.");
    expect(reconcileReuseClaim("Plan ready.", [bolognese])).toBe("Plan ready.");
  });
});

describe("the learning card never promises restraint the plan does not show", () => {
  const ins = insights({ cuisinesAvoided: [{ cuisine: "Mexican", score: -6 }] });
  const line = "Mexican hasn't landed well — we'll use it sparingly.";
  const texts = (nights: { cuisine_type: string | null }[]) =>
    renderInsightsForUser(ins, countCuisineNights(nights)).map((i) => i.text);

  it("says it when the plan has that cuisine on one night or none", () => {
    expect(texts([{ cuisine_type: "Italian" }])).toContain(line);
    expect(texts([{ cuisine_type: "Mexican" }, { cuisine_type: "Italian" }])).toContain(line);
  });

  it("does not say it when the plan has that cuisine on two or more nights", () => {
    expect(texts([{ cuisine_type: "Mexican" }, { cuisine_type: "mexican " }, { cuisine_type: null }])).not.toContain(line);
  });
});

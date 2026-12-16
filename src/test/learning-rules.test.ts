import { describe, expect, it } from "vitest";
import { enforceLearningRules, type LearningInsights } from "../../supabase/functions/_shared/learningModel";

const insights = (over: Partial<LearningInsights> = {}): LearningInsights => ({
  cuisinesLoved: [], cuisinesAvoided: [], proteinsLoved: [], proteinsAvoided: [], dayPatterns: [],
  cookThroughRate: null, swapRate: 0, effortOverloadRate: 0, prepToleranceDrift: null, recommendedMaxPrep: null,
  hardExcludeMeals: [], softAvoidMeals: [], lovedMeals: [], okayOnlyMeals: [],
  takeoutFidelity: { overallSuggestedRate: null, sampleSize: 0, perDay: [], keepers: [], misses: [], alternativeChoices: [] },
  totalFeedback: 0, totalCheckins: 0, ...over,
});

const cook = (day_of_week: number, meal_name: string, cuisine_type: string, notes: string | null = null) => ({
  day_of_week, meal_mode: "cook", meal_name, cuisine_type, notes,
});

const mexicanNotLanded = insights({ cuisinesAvoided: [{ cuisine: "Mexican", score: -6 }] });

describe("a cuisine that hasn't landed well appears on at most one night", () => {
  it("keeps the first night and puts a visible swap note on every extra night", () => {
    const week = [
      cook(0, "Chicken Tacos", "Mexican"),
      cook(1, "Lemon Salmon", "American"),
      cook(2, "Beef Enchiladas", "Mexican"),
      cook(4, "Burrito Bowls", "mexican "),
    ];
    const { days, flags } = enforceLearningRules({ newDays: week, insights: mexicanNotLanded, savedMealNames: [] });

    expect(flags.map((f) => [f.day_of_week, f.rule])).toEqual([[2, "cuisine_limit"], [4, "cuisine_limit"]]);
    expect(days[0].notes).toBeNull();
    expect(days[1].notes).toBeNull();
    for (const day of [days[2], days[3]]) {
      expect(day.notes).toContain("Mexican hasn't landed well");
      expect(day.notes).toContain("Swap this dinner");
    }
    // Unflagged nights of that cuisine: exactly one.
    expect(days.filter((d) => d.cuisine_type.trim().toLowerCase() === "mexican" && !d.notes)).toHaveLength(1);
  });

  it("counts a kept (already lived) night towards the limit without touching it", () => {
    const kept = [cook(0, "Chicken Tacos", "Mexican")];
    const { days, flags } = enforceLearningRules({
      newDays: [cook(3, "Beef Enchiladas", "Mexican")], keptDays: kept, insights: mexicanNotLanded, savedMealNames: [],
    });
    expect(flags).toHaveLength(1);
    expect(days[0].notes).toContain("Swap this dinner");
    expect(kept[0].notes).toBeNull();
  });

  it("keeps an existing note after the swap note", () => {
    const { days } = enforceLearningRules({
      newDays: [cook(0, "Chicken Tacos", "Mexican"), cook(1, "Beef Enchiladas", "Mexican", "Double the rice.")],
      insights: mexicanNotLanded, savedMealNames: [],
    });
    expect(days[1].notes).toMatch(/Swap this dinner.*Double the rice\.$/);
  });

  it("does not limit a cuisine that is only mildly disliked", () => {
    const mild = insights({ cuisinesAvoided: [{ cuisine: "Mexican", score: -2 }] });
    const week = [cook(0, "Chicken Tacos", "Mexican"), cook(2, "Beef Enchiladas", "Mexican")];
    expect(enforceLearningRules({ newDays: week, insights: mild, savedMealNames: [] }).flags).toEqual([]);
  });
});

describe("a meal whose only rating is Okay is not repeated next week", () => {
  const okayOnly = insights({ okayOnlyMeals: ["Sheet Pan Sausage"] });
  const week = [cook(0, "Sheet-Pan Sausage", "American"), cook(1, "Lemon Salmon", "American")];

  it("flags the repeat with a visible swap note", () => {
    const { days, flags } = enforceLearningRules({ newDays: week, insights: okayOnly, savedMealNames: [] });
    expect(flags).toEqual([expect.objectContaining({ day_of_week: 0, rule: "okay_repeat" })]);
    expect(days[0].notes).toContain("rated this one just Okay");
    expect(days[0].notes).toContain("Swap this dinner");
    expect(days[1].notes).toBeNull();
  });

  it("leaves it alone when it is a saved family favourite", () => {
    const result = enforceLearningRules({ newDays: week, insights: okayOnly, savedMealNames: ["Sheet Pan Sausage"] });
    expect(result.flags).toEqual([]);
    expect(result.days).toEqual(week);
  });
});

describe("normal plans pass through unchanged", () => {
  it("returns the same days and no flags", () => {
    const week = [
      cook(0, "Chicken Tacos", "Mexican"),
      cook(1, "Lemon Salmon", "American", "Use the grill."),
      cook(2, "Spaghetti Bolognese", "Italian"),
      { day_of_week: 3, meal_mode: "takeout", meal_name: "Pizza night", cuisine_type: "Italian", notes: null },
    ];
    const result = enforceLearningRules({
      newDays: week, insights: insights({ okayOnlyMeals: ["Veggie Stir Fry"] }), savedMealNames: [],
    });
    expect(result.flags).toEqual([]);
    expect(result.days).toEqual(week);
  });
});

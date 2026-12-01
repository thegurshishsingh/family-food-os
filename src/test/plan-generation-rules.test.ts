import { describe, it, expect } from "vitest";
import {
  computePlanWeekStart,
  formatStartDay,
  formatWeekRange,
  isPlanCurrentWeek,
  isPlanFutureWeek,
} from "@/lib/weekDates";
import { countPlanNights, countSetupNights } from "@/lib/nightCounts";
import {
  detectIngredientBaseServings,
  resolvePerServingMacros,
  scaleIngredientQuantity,
} from "@/lib/nutrition";
import { parseBudgetInput } from "@/lib/budget";
import { toPossessive } from "@/lib/possessive";
import { getCleanDisplayName, getNameInitials } from "@/lib/displayName";
import { syncChildAgeBandSlots } from "@/lib/childAgeBands";

describe("weekDates (Bug #2)", () => {
  it("assigns a full-week plan generated on Monday Nov 30 to week_start 2026-11-30", () => {
    expect(computePlanWeekStart("2026-11-30", { isPartialWeek: false, isReplan: false })).toBe("2026-11-30");
  });

  it("keeps smart partial vs next-week behavior later in the week", () => {
    expect(computePlanWeekStart("2026-12-03", { isPartialWeek: true })).toBe("2026-11-30");
    expect(computePlanWeekStart("2026-12-03", { isPartialWeek: false })).toBe("2026-12-07");
    expect(computePlanWeekStart("2026-12-03", { isReplan: true })).toBe("2026-11-30");
  });

  it("gates current vs future week checks by actual local date", () => {
    expect(isPlanCurrentWeek("2026-12-07", "2026-11-30")).toBe(false);
    expect(isPlanFutureWeek("2026-12-07", "2026-11-30")).toBe(true);
    expect(isPlanCurrentWeek("2026-11-30", "2026-11-30")).toBe(true);
    expect(isPlanCurrentWeek("2026-11-30", "2026-12-06")).toBe(true);
    expect(isPlanCurrentWeek("2026-11-30", "2026-12-07")).toBe(false);
  });

  it("formats week ranges and start days clearly", () => {
    expect(formatWeekRange("2026-12-07")).toBe("Dec 7 to 13");
    expect(formatWeekRange("2026-11-30")).toBe("Nov 30 to Dec 6");
    expect(formatWeekRange("2026-12-07", { includeYear: true })).toBe("Dec 7 to 13, 2026");
    expect(formatStartDay("2026-12-07")).toBe("Monday, Dec 7");
  });
});

describe("nightCounts (Bug #3)", () => {
  it("counts leftovers separately from convenience nights", () => {
    const counts = countPlanNights([
      { meal_mode: "cook" },
      { meal_mode: "cook" },
      { meal_mode: "cook" },
      { meal_mode: "leftovers" },
      { meal_mode: "takeout" },
      { meal_mode: "cook" },
      { meal_mode: "cook" },
    ]);
    expect(counts).toEqual({
      total: 7,
      cook: 5,
      leftovers: 1,
      takeout: 1,
      dineOut: 0,
      emergency: 0,
      convenience: 1,
    });
  });

  it("computes wizard setup counts using the same definition", () => {
    const counts = countSetupNights({
      totalDays: 7,
      takeoutDays: [],
      dineOutDays: [],
      leftoverDays: [3],
    });
    expect(counts.cook).toBe(6);
    expect(counts.leftovers).toBe(1);
    expect(counts.convenience).toBe(0);
  });
});

describe("recipe scaling & per-serving nutrition (Bug #4)", () => {
  const legacySpaghetti1Serving = [
    { name: "Ground Beef (85/15)", quantity: "4", unit: "oz" },
    { name: "Spaghetti Pasta", quantity: "2.5", unit: "oz" },
    { name: "Marinara Sauce", quantity: "0.5", unit: "cup" },
    { name: "Zucchini (grated)", quantity: "0.5", unit: "cup" },
    { name: "Carrots (finely diced)", quantity: "0.25", unit: "cup" },
    { name: "Olive Oil", quantity: "1", unit: "tbsp" },
    { name: "Parmesan Cheese", quantity: "2", unit: "tbsp" },
  ];

  const householdSpaghetti3Servings = [
    { name: "Ground Beef (85/15)", quantity: "12", unit: "oz" },
    { name: "Spaghetti Pasta", quantity: "7.5", unit: "oz" },
    { name: "Marinara Sauce", quantity: "1.5", unit: "cup" },
    { name: "Zucchini (grated)", quantity: "1.5", unit: "cup" },
    { name: "Carrots (finely diced)", quantity: "0.75", unit: "cup" },
    { name: "Olive Oil", quantity: "3", unit: "tbsp" },
    { name: "Parmesan Cheese", quantity: "6", unit: "tbsp" },
  ];

  it("detects legacy 1-serving ingredients and scales them to 3 household servings", () => {
    const base = detectIngredientBaseServings(legacySpaghetti1Serving, 3);
    expect(base).toBe(1);
    expect(scaleIngredientQuantity("4", 3 / base)).toBe("12");
    expect(scaleIngredientQuantity("2.5", 3 / base)).toBe("7½");
  });

  it("keeps per-serving macros identical between 1-serving legacy and 3-serving household ingredients", () => {
    const base3 = detectIngredientBaseServings(householdSpaghetti3Servings, 3);
    expect(base3).toBe(3);
    const macrosLegacy = resolvePerServingMacros({ calories: 698 }, legacySpaghetti1Serving, 3);
    const macrosHousehold = resolvePerServingMacros({ calories: 698 }, householdSpaghetti3Servings, 3);
    expect(macrosHousehold.calories).toBe(macrosLegacy.calories);
    expect(macrosHousehold.protein_g).toBeCloseTo(macrosLegacy.protein_g, 0);
  });
});

describe("parseBudgetInput (Bug #6)", () => {
  it("parses $150, 150, and formatted currency cleanly", () => {
    expect(parseBudgetInput("$150")).toBe(150);
    expect(parseBudgetInput("150")).toBe(150);
    expect(parseBudgetInput("$1,250.50")).toBe(1250.5);
    expect(parseBudgetInput("")).toBeNull();
    expect(parseBudgetInput("-10")).toBeNull();
    expect(parseBudgetInput("not a number")).toBeNull();
  });
});

describe("possessives, display names, and child age bands (Batch 2)", () => {
  it("formats household possessives cleanly for names ending in s and others", () => {
    expect(toPossessive("The Testers")).toBe("The Testers'");
    expect(toPossessive("The Joneses")).toBe("The Joneses'");
    expect(toPossessive("My Family")).toBe("My Family's");
    expect(toPossessive("  ")).toBe("");
  });

  it("never exposes an email address as display name or avatar initials", () => {
    expect(getCleanDisplayName("realdeal@muse.ai", "realdeal@muse.ai")).toBeNull();
    expect(getNameInitials("realdeal@muse.ai", "realdeal@muse.ai")).toBeNull();
    expect(getCleanDisplayName("Mandeep Singh", "mandeep@familyfoodos.com")).toBe("Mandeep Singh");
    expect(getNameInitials("Mandeep Singh", "mandeep@familyfoodos.com")).toBe("MS");
    expect(getNameInitials("Isabelle", "isabelle@familyfoodos.com")).toBe("I");
  });

  it("keeps per-child age band slots in sync with child count", () => {
    expect(syncChildAgeBandSlots([], 2)).toEqual(["", ""]);
    expect(syncChildAgeBandSlots(["1–3 (toddler)", "5–10 (school age)"], 1)).toEqual(["1–3 (toddler)"]);
    expect(syncChildAgeBandSlots(["1–3 (toddler)"], 0)).toEqual([]);
  });
});
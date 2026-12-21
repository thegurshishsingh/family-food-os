// One check for every AI-written dinner before it is saved (plan generation, swaps, meal search).
// Numbers we know are wrong are never shown: a meal that fails keeps its recipe and loses its nutrition.

export interface MacroSet {
  calories?: number | null;
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  fiber_g?: number | null;
}

export const EMPTY_MACROS = { calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null };

export const COOK_CALORIES_MIN = 250;
export const COOK_CALORIES_MAX = 1100;
export const MACRO_TOLERANCE = 0.2;
export const STARCH_MIN_CARBS = 30;

/** Takeout and eat-out nights have no recipe, so they never carry nutrition. */
export const isNoNutritionMode = (mode: string | null | undefined) => mode === "takeout" || mode === "dine_out";

const NOT_STARCH = /cauliflower[- ]rice|riced\s+\w+|rice\s+(wine\s+)?vinegar|rice\s+paper|bread\s?crumbs?|breaded|taco\s+seasoning|taco[- ]spiced|taco[- ]seasoned/gi;
const STARCH = /\b(pasta|tortellini|orzo|noodles?|rice|tortillas?|tacos?|bread|pizzas?|potato(es)?|couscous)\b/i;

/** A dish built on pasta, rice, tortillas, bread, pizza, potatoes or couscous, judged by its name. */
export function isStarchBased(mealName: string | null | undefined): boolean {
  return STARCH.test((mealName ?? "").replace(NOT_STARCH, " "));
}

/** Reasons the per-serving numbers cannot be right; empty when they pass. */
export function nutritionProblems(
  meal: { meal_mode?: string | null; meal_name?: string | null },
  macros: MacroSet,
): string[] {
  const calories = Number(macros.calories);
  const protein = Number(macros.protein_g) || 0;
  const carbs = Number(macros.carbs_g) || 0;
  const fat = Number(macros.fat_g) || 0;
  if (!Number.isFinite(calories) || calories <= 0) return ["no calories"];
  const problems: string[] = [];
  const mode = meal.meal_mode ?? "cook";
  if (mode === "cook" && (calories < COOK_CALORIES_MIN || calories > COOK_CALORIES_MAX)) {
    problems.push(`calories ${calories} outside ${COOK_CALORIES_MIN}-${COOK_CALORIES_MAX}`);
  }
  const fromMacros = 4 * protein + 4 * carbs + 9 * fat;
  if (fromMacros <= 0 || Math.abs(calories - fromMacros) > MACRO_TOLERANCE * fromMacros) {
    problems.push(`calories ${calories} do not match macros (${Math.round(fromMacros)})`);
  }
  if (isStarchBased(meal.meal_name) && carbs < STARCH_MIN_CARBS) {
    problems.push(`starch dish with ${carbs} g carbs`);
  }
  return problems;
}

/**
 * The nutrition to save for a meal: the normalized numbers when they pass, else the model's own
 * numbers when those pass, else nothing. Takeout and eat-out nights always get nothing.
 * Leftover nights are left alone here: they copy their source dinner afterwards.
 */
export function settleNutrition(
  meal: { meal_mode?: string | null; meal_name?: string | null },
  normalized: MacroSet,
  original: MacroSet,
): { macros: MacroSet; problems: string[] } {
  if (isNoNutritionMode(meal.meal_mode)) return { macros: { ...EMPTY_MACROS }, problems: [] };
  if (meal.meal_mode === "leftovers") return { macros: normalized, problems: [] };
  const first = nutritionProblems(meal, normalized);
  if (!first.length) return { macros: normalized, problems: [] };
  if (!nutritionProblems(meal, original).length) return { macros: original, problems: [] };
  return { macros: { ...EMPTY_MACROS }, problems: first };
}

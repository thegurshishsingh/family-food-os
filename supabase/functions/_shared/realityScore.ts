import { countPlanNights } from "./nightCounts.ts";

// Deterministic Reality Score calculator.
// Runs AFTER the AI generates the plan, producing a transparent, signal-based 0-100 score
// and a factual summary derived strictly from the actual plan and household preferences.

export type ScoreInputs = {
  days: Array<{
    day_of_week: number;
    meal_mode: "cook" | "leftovers" | "takeout" | "dine_out" | "emergency";
    meal_name?: string;
    prep_time_minutes?: number | null;
    calories?: number | null;
    cuisine_type?: string | null;
    takeout_budget?: number | null;
    ingredients?: Array<{ name?: string; quantity?: string | number | null; unit?: string | null }> | null;
  }>;
  household: {
    num_adults: number;
    num_children: number;
    child_age_bands?: string[] | null;
  };
  preferences?: {
    cooking_time_tolerance?: string | null; // minimal | low | medium | high
    weekly_grocery_budget?: number | null;
    preferred_takeout_frequency?: number | null;
    cuisines_liked?: string[] | null;
    cuisines_disliked?: string[] | null;
    allergies?: string[] | null;
    foods_to_avoid?: string[] | null;
    health_goal?: string | null;
  } | null;
  contextFlags?: string[]; // e.g. ["chaotic_week", "newborn_in_house"]
  // Recent behavioral signals (last 28 days)
  signals?: {
    totalCheckins: number;
    effortTooMuchRate: number;   // 0-1
    cookThroughRate: number | null; // 0-1, null if not enough data
    kidsRefusedRate: number;     // 0-1
    orderedOutRate: number;      // 0-1
    dislikedMealsCount: number;  // 28d window
    lovedMealsCount: number;     // 28d window
  };
};

export type ScoreResult = {
  score: number;          // 0-100
  message: string;        // user-facing summary
  internal_breakdown: Record<string, number>; // for debugging / future UI
};

const TOLERANCE_MAX_PREP: Record<string, number> = {
  minimal: 15,
  low: 25,
  medium: 40,
  high: 60,
};

const MAIN_PROTEIN_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "ground beef", regex: /\bground\s+beef\b/i },
  { label: "chicken", regex: /\bchicken\b/i },
  { label: "ground turkey", regex: /\bground\s+turkey\b/i },
  { label: "salmon", regex: /\bsalmon\b/i },
  { label: "shrimp", regex: /\b(shrimp|prawns?)\b/i },
  { label: "pork", regex: /\b(pork|sausage)\b/i },
  { label: "tofu", regex: /\btofu\b/i },
  { label: "white fish", regex: /\b(cod|tilapia|halibut|haddock)\b/i },
];

function findSharedMainProtein(
  cookDays: ScoreInputs["days"],
): { protein: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const day of cookDays) {
    const text = [
      day.meal_name || "",
      ...(Array.isArray(day.ingredients) ? day.ingredients.map((i) => i?.name || "") : []),
    ].join(" ");
    for (const { label, regex } of MAIN_PROTEIN_PATTERNS) {
      if (regex.test(text)) {
        counts.set(label, (counts.get(label) || 0) + 1);
        break; // count primary protein once per meal
      }
    }
  }
  let best: { protein: string; count: number } | null = null;
  for (const [protein, count] of counts.entries()) {
    if (count >= 2 && (!best || count > best.count)) {
      best = { protein, count };
    }
  }
  return best;
}

export function computeRealityScore(inputs: ScoreInputs): ScoreResult {
  const { days, household, preferences, contextFlags = [], signals } = inputs;
  const breakdown: Record<string, number> = {};

  if (!days.length) {
    return { score: 80, message: "Plan ready.", internal_breakdown: {} };
  }

  // Start from a neutral 75 and adjust.
  let score = 75;

  const nightCounts = countPlanNights(days);
  const cookDays = days.filter(d => d.meal_mode === "cook");
  const cookRatio = nightCounts.cook / Math.max(nightCounts.total, 1);

  // 1. Cook-to-convenience balance (target: 50-75% cook for most families)
  let cookAdj = 0;
  if (cookRatio > 0.85) cookAdj = -10;          // almost everything is cook → hard
  else if (cookRatio > 0.7) cookAdj = -3;
  else if (cookRatio >= 0.4) cookAdj = +6;      // sweet spot
  else if (cookRatio >= 0.2) cookAdj = +2;
  else cookAdj = -4;                             // too few cook nights — defeats the purpose
  breakdown.cook_balance = cookAdj;
  score += cookAdj;

  // 2. Prep time vs tolerance
  const tolerance = preferences?.cooking_time_tolerance || "medium";
  const maxPrep = TOLERANCE_MAX_PREP[tolerance] ?? 40;
  const cookPreps = cookDays.map(d => d.prep_time_minutes || 30);
  const avgPrep = cookPreps.length ? cookPreps.reduce((a, b) => a + b, 0) / cookPreps.length : 0;
  const overTolerance = cookPreps.filter(p => p > maxPrep).length;
  let prepAdj = 0;
  if (avgPrep > maxPrep + 15) prepAdj = -12;
  else if (avgPrep > maxPrep) prepAdj = -6;
  else if (avgPrep <= maxPrep * 0.7) prepAdj = +5;
  if (overTolerance >= 3) prepAdj -= 4;
  breakdown.prep_time = prepAdj;
  score += prepAdj;

  // 3. Cuisine variety (no clustering, no consecutive repeats)
  const cuisines = cookDays.map(d => d.cuisine_type).filter(Boolean) as string[];
  const uniqueCuisines = new Set(cuisines).size;
  let varietyAdj = 0;
  if (cookDays.length >= 4) {
    const varietyRatio = uniqueCuisines / cookDays.length;
    if (varietyRatio >= 0.75) varietyAdj = +4;
    else if (varietyRatio >= 0.5) varietyAdj = +1;
    else varietyAdj = -4;
  }
  // consecutive same-cuisine penalty
  let consecutiveRepeats = 0;
  for (let i = 1; i < days.length; i++) {
    const prev = days[i - 1];
    const curr = days[i];
    if (prev.cuisine_type && curr.cuisine_type && prev.cuisine_type === curr.cuisine_type) {
      consecutiveRepeats++;
    }
  }
  if (consecutiveRepeats > 0) varietyAdj -= consecutiveRepeats * 3;
  breakdown.variety = varietyAdj;
  score += varietyAdj;

  // 4. Calorie spread (no extreme spikes/dips)
  const cals = days.map(d => d.calories || 0).filter(c => c > 0);
  let calAdj = 0;
  if (cals.length >= 3) {
    const avgCal = cals.reduce((a, b) => a + b, 0) / cals.length;
    const variance = cals.reduce((s, c) => s + Math.pow(c - avgCal, 2), 0) / cals.length;
    const stdev = Math.sqrt(variance);
    if (stdev / avgCal < 0.2) calAdj = +2;
    else if (stdev / avgCal > 0.5) calAdj = -3;
  }
  breakdown.nutrition = calAdj;
  score += calAdj;

  // 5. Family / context adjustments
  let contextAdj = 0;
  const hardContexts = ["chaotic_week", "newborn_in_house", "sick_week", "one_parent_traveling"];
  const activeHard = contextFlags.filter(t => hardContexts.includes(t)).length;
  if (activeHard > 0) {
    // In hard weeks, cook-heavy plans are punished more, convenience-heavy plans rewarded
    if (cookRatio > 0.6) contextAdj = -8 * activeHard;
    else if (cookRatio < 0.4) contextAdj = +4;
  }
  if (household.num_children >= 2 && cookRatio > 0.7 && avgPrep > 30) {
    contextAdj -= 4; // many kids + lots of cooking + slow meals = unrealistic
  }
  breakdown.context = contextAdj;
  score += contextAdj;

  // 6. Behavioral learning (last 28 days)
  let learningAdj = 0;
  if (signals && signals.totalCheckins >= 3) {
    if (signals.effortTooMuchRate > 0.4 && avgPrep > 25) learningAdj -= 8;
    if (signals.effortTooMuchRate > 0.4 && avgPrep <= 20) learningAdj += 3; // we adapted
    if (signals.cookThroughRate !== null) {
      if (signals.cookThroughRate < 0.5 && cookRatio > 0.6) learningAdj -= 6;
      if (signals.cookThroughRate > 0.75) learningAdj += 4;
    }
    if (signals.kidsRefusedRate > 0.3 && household.num_children > 0) learningAdj -= 4;
    if (signals.orderedOutRate > 0.3 && cookRatio > 0.6) learningAdj -= 5;
  }
  breakdown.learning = learningAdj;
  score += learningAdj;

  // Clamp
  score = Math.max(20, Math.min(100, Math.round(score)));

  const sharedProtein = findSharedMainProtein(cookDays);

  return {
    score,
    message: buildMessage(score, {
      nightCounts,
      avgPrep,
      tolerance,
      healthGoal: preferences?.health_goal || null,
      sharedProtein,
      signals,
    }),
    internal_breakdown: breakdown,
  };
}

function buildMessage(
  score: number,
  ctx: {
    nightCounts: ReturnType<typeof countPlanNights>;
    avgPrep: number;
    tolerance: string;
    healthGoal: string | null;
    sharedProtein: { protein: string; count: number } | null;
    signals?: ScoreInputs["signals"];
  },
): string {
  const prep = Math.round(ctx.avgPrep);
  const { cook, leftovers, convenience } = ctx.nightCounts;

  const nightParts: string[] = [`${cook} cook night${cook === 1 ? "" : "s"}`];
  if (leftovers > 0) nightParts.push(`${leftovers} leftover night${leftovers === 1 ? "" : "s"}`);
  if (convenience > 0) nightParts.push(`${convenience} convenience night${convenience === 1 ? "" : "s"}`);
  const nightsSummary = nightParts.join(", ");

  const extraParts: string[] = [];
  if (ctx.sharedProtein) {
    extraParts.push(`reuses ${ctx.sharedProtein.protein} across ${ctx.sharedProtein.count} cook nights`);
  }
  if (ctx.healthGoal && ctx.healthGoal !== "Balanced family eating") {
    extraParts.push(`aligned with your ${ctx.healthGoal.toLowerCase()} goal`);
  }
  const extraSentence = extraParts.length ? ` It ${extraParts.join(" and ")}.` : "";

  if (score >= 85) {
    return `Very doable week — ${nightsSummary}, averaging ~${prep} min of prep on cook nights.${extraSentence}`;
  }
  if (score >= 70) {
    return `Solid balance — ${nightsSummary}, averaging ~${prep} min of prep on cook nights.${extraSentence}`;
  }
  if (score >= 55) {
    const hint = ctx.signals && ctx.signals.effortTooMuchRate > 0.4
      ? "Recent check-ins suggest cook nights have felt heavy — consider swapping one for leftovers or takeout."
      : "A few nights run long. If energy dips, swap one cook night for leftovers.";
    return `Moderately ambitious (${nightsSummary}, ~${prep} min avg prep). ${hint}`;
  }
  return `Ambitious week (${nightsSummary}, ~${prep} min avg prep). Consider trimming a cook night or swapping to quicker recipes.`;
}

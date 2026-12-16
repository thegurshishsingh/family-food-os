// ============================================================
// Layered Learning Model
// ============================================================
// Aggregates feedback, check-ins, and execution signals into
// structured insights the AI can reason over — and the UI can
// surface as "What we learned this week".
//
// Memory horizon: weighted layers
//   - Last 28 days  ×3
//   - Last 90 days  ×2
//   - All-time      ×1
//
// All counts in the public Insight object are *weighted* sums.
// ============================================================

const DAY_MS = 24 * 60 * 60 * 1000;

type FeedbackRow = {
  meal_name: string;
  feedback: string; // loved | kids_refused | too_hard | great_leftovers | reorder | ...
  created_at: string;
  plan_day_id?: string | null;
};

type CheckinRow = {
  tags: string[] | null;
  effort_level: string | null;
  outcome?: string | null;     // canonical structured outcome (added 2026-04)
  plan_day_id: string;
  created_at: string;
};

type PlanDayRow = {
  id: string;
  day_of_week: number;
  meal_name: string | null;
  cuisine_type: string | null;
  prep_time_minutes: number | null;
  meal_mode: string;
  was_swapped?: boolean | null;
};

export type LearningInsights = {
  // Per-cuisine sentiment
  cuisinesLoved: { cuisine: string; score: number }[];
  cuisinesAvoided: { cuisine: string; score: number }[];

  // Per-protein sentiment (heuristic from meal name)
  proteinsLoved: { protein: string; score: number }[];
  proteinsAvoided: { protein: string; score: number }[];

  // Per-day-of-week patterns (0=Mon..6=Sun)
  dayPatterns: {
    day_of_week: number;
    effortTooHardRate: number;
    kidsRefusedRate: number;
    orderedOutRate: number;
    lovedRate: number;
    sampleSize: number;
  }[];

  // Plan execution (across all weeks observed)
  cookThroughRate: number | null;     // cooked / (cooked + ordered_out)
  swapRate: number;                   // swapped meals / total cook plan_days observed
  effortOverloadRate: number;         // % check-ins marked too_much

  // Tolerance drift — has the family started skipping/swapping long-prep meals?
  prepToleranceDrift: "tightening" | "stable" | "loosening" | null;
  recommendedMaxPrep: number | null;  // suggested cap based on what they actually cook

  // Hard rules derived from feedback
  hardExcludeMeals: string[];         // disliked 2+ times in last 28 days
  softAvoidMeals: string[];           // disliked 1x in last 28 days
  lovedMeals: string[];               // any love in last 90 days
  okayOnlyMeals: string[];            // rated in the last 14 days and never rated anything but "okay"

  // Takeout fidelity — did the family actually order what we suggested?
  takeoutFidelity: {
    overallSuggestedRate: number | null;   // suggested / (suggested + different)
    sampleSize: number;
    perDay: {
      day_of_week: number;
      suggestedCount: number;
      differentCount: number;
      sampleSize: number;
    }[];
    keepers: string[];                     // suggested meals that got ordered (winners)
    misses: string[];                      // suggested meals where family picked something else
    alternativeChoices: string[];          // free-text "ordered: X" notes (most recent)
  };

  // Confidence
  totalFeedback: number;
  totalCheckins: number;
};

// ─── Helpers ─────────────────────────────────────────────────

function weightForAge(createdAt: string, now: number): number {
  const ageDays = (now - new Date(createdAt).getTime()) / DAY_MS;
  if (ageDays <= 28) return 3;
  if (ageDays <= 90) return 2;
  return 1;
}

// Best-effort protein extraction from a meal name.
const PROTEIN_KEYWORDS: Array<[string, RegExp]> = [
  ["chicken",   /\b(chicken|poulet|rotisserie)\b/i],
  ["beef",      /\b(beef|steak|burger|brisket|meatball|meatloaf)\b/i],
  ["pork",      /\b(pork|bacon|ham|sausage|chorizo|prosciutto)\b/i],
  ["seafood",   /\b(salmon|tuna|cod|shrimp|prawn|fish|tilapia|halibut|scallop|crab|lobster|seafood)\b/i],
  ["turkey",    /\b(turkey)\b/i],
  ["lamb",      /\b(lamb)\b/i],
  ["tofu",      /\b(tofu|tempeh|seitan)\b/i],
  ["eggs",      /\b(egg|frittata|omelet|quiche|shakshuka)\b/i],
  ["beans",     /\b(bean|lentil|chickpea|hummus|dal|chili)\b/i],
  ["pasta",     /\b(pasta|spaghetti|lasagna|fettuccine|penne|ravioli|gnocchi|noodle|ramen|udon)\b/i],
  ["pizza",     /\b(pizza|flatbread|calzone)\b/i],
  ["vegetable", /\b(veggie|vegetable|salad|stir.?fry)\b/i],
];

function extractProtein(mealName: string | null | undefined): string | null {
  if (!mealName) return null;
  for (const [label, re] of PROTEIN_KEYWORDS) {
    if (re.test(mealName)) return label;
  }
  return null;
}

const POSITIVE_FEEDBACK = new Set(["loved", "reorder", "great_leftovers"]);
const NEGATIVE_FEEDBACK = new Set(["kids_refused", "too_hard", "not_again"]);

const POSITIVE_TAGS = new Set(["everyone_liked", "easy_win", "great_leftovers", "cooked_it"]);
const NEGATIVE_TAGS = new Set(["kids_refused", "too_hard", "not_again", "ordered_out"]);

// Map a check-in row to its canonical outcome. Prefers the structured
// `outcome` column (added 2026-04); falls back to deriving from tags +
// effort_level for older rows so historical data still contributes.
function effectiveOutcome(c: CheckinRow): string {
  if (c.outcome) return c.outcome;
  const tags = new Set(c.tags ?? []);
  if (tags.has("not_again")) return "not_again";
  if (tags.has("kids_refused")) return "kids_refused";
  if (tags.has("too_much_work") || c.effort_level === "too_much") return "too_hard";
  if (tags.has("ordered_out")) return "ordered_out";
  if (tags.has("great_leftovers")) return "leftovers";
  if (tags.has("everyone_liked")) return "cooked_loved";
  if (tags.has("cooked_it") || tags.has("easy_win")) return "cooked_fine";
  if (c.effort_level === "easy" || c.effort_level === "fine") return "cooked_fine";
  return "neutral";
}

// ─── Main entry point ────────────────────────────────────────

export function computeLearningInsights(args: {
  feedback: FeedbackRow[];
  checkins: CheckinRow[];
  planDays: PlanDayRow[];   // all plan_days the user has had (for swap rate, day patterns)
  now?: number;
}): LearningInsights {
  const now = args.now ?? Date.now();
  const dayMap = new Map(args.planDays.map(d => [d.id, d]));
  const twentyEightDaysAgo = now - 28 * DAY_MS;

  // ── Cuisine + protein sentiment from feedback ──
  const cuisineSent: Record<string, number> = {};
  const proteinSent: Record<string, number> = {};
  // Also build meal-level dislike counts for hard-exclude rule
  const dislikeCounts: Record<string, { count: number; lastAt: string }> = {};
  const lovedNames = new Set<string>();

  for (const f of args.feedback) {
    const w = weightForAge(f.created_at, now);
    const direction = POSITIVE_FEEDBACK.has(f.feedback) ? +1 : NEGATIVE_FEEDBACK.has(f.feedback) ? -1 : 0;
    if (direction === 0) continue;

    // Find the linked plan_day for cuisine
    const pd = f.plan_day_id ? dayMap.get(f.plan_day_id) : undefined;
    const cuisine = pd?.cuisine_type;
    if (cuisine) cuisineSent[cuisine] = (cuisineSent[cuisine] ?? 0) + direction * w;

    const protein = extractProtein(pd?.meal_name) ?? extractProtein(f.meal_name);
    if (protein) proteinSent[protein] = (proteinSent[protein] ?? 0) + direction * w;

    // Loved/dislike tracking (unweighted, recency window only)
    const created = new Date(f.created_at).getTime();
    if (direction > 0 && created >= now - 90 * DAY_MS) lovedNames.add(f.meal_name);
    if (NEGATIVE_FEEDBACK.has(f.feedback) && created >= twentyEightDaysAgo) {
      const cur = dislikeCounts[f.meal_name] ?? { count: 0, lastAt: f.created_at };
      cur.count += 1;
      if (f.created_at > cur.lastAt) cur.lastAt = f.created_at;
      dislikeCounts[f.meal_name] = cur;
    }
  }

  const cuisinesLoved = Object.entries(cuisineSent)
    .filter(([_, s]) => s > 0).sort((a, b) => b[1] - a[1])
    .slice(0, 5).map(([cuisine, score]) => ({ cuisine, score: Math.round(score * 10) / 10 }));
  const cuisinesAvoided = Object.entries(cuisineSent)
    .filter(([_, s]) => s < 0).sort((a, b) => a[1] - b[1])
    .slice(0, 5).map(([cuisine, score]) => ({ cuisine, score: Math.round(score * 10) / 10 }));
  const proteinsLoved = Object.entries(proteinSent)
    .filter(([_, s]) => s > 0).sort((a, b) => b[1] - a[1])
    .slice(0, 5).map(([protein, score]) => ({ protein, score: Math.round(score * 10) / 10 }));
  const proteinsAvoided = Object.entries(proteinSent)
    .filter(([_, s]) => s < 0).sort((a, b) => a[1] - b[1])
    .slice(0, 5).map(([protein, score]) => ({ protein, score: Math.round(score * 10) / 10 }));

  const hardExcludeMeals = Object.entries(dislikeCounts)
    .filter(([_, v]) => v.count >= 2).map(([n]) => n);
  const softAvoidMeals = Object.entries(dislikeCounts)
    .filter(([_, v]) => v.count === 1).map(([n]) => n);
  const lovedMeals = Array.from(lovedNames);

  // Meals whose only rating is "Okay", rated recently enough to matter for the next plan.
  const ratingsByMeal = new Map<string, { name: string; allOkay: boolean; lastAt: number }>();
  for (const f of args.feedback) {
    if (!f.meal_name || f.meal_name.startsWith("Ordered: ")) continue;
    const key = normalizeMealName(f.meal_name);
    const at = new Date(f.created_at).getTime();
    const cur = ratingsByMeal.get(key) ?? { name: f.meal_name, allOkay: true, lastAt: 0 };
    if (f.feedback !== "okay") cur.allOkay = false;
    if (at > cur.lastAt) cur.lastAt = at;
    ratingsByMeal.set(key, cur);
  }
  const okayOnlyMeals = Array.from(ratingsByMeal.values())
    .filter((r) => r.allOkay && r.lastAt >= now - 14 * DAY_MS)
    .map((r) => r.name);

  // ── Per-day-of-week patterns from check-ins ──
  // Uses the structured `outcome` (with tag fallback) for sharper signals.
  type DayAcc = {
    tooHard: number;
    kidsRefused: number;
    orderedOut: number;
    loved: number;
    total: number;
  };
  const dayAcc: Record<number, DayAcc> = {};
  let totalTooMuch = 0, totalCooked = 0, totalOrderedOut = 0;

  for (const c of args.checkins) {
    const pd = dayMap.get(c.plan_day_id);
    if (!pd) continue;
    const dow = pd.day_of_week;
    if (!dayAcc[dow]) dayAcc[dow] = { tooHard: 0, kidsRefused: 0, orderedOut: 0, loved: 0, total: 0 };
    const acc = dayAcc[dow];
    acc.total += 1;

    const outcome = effectiveOutcome(c);
    if (outcome === "too_hard")     { acc.tooHard += 1; totalTooMuch += 1; }
    if (outcome === "kids_refused")   acc.kidsRefused += 1;
    if (outcome === "ordered_out")  { acc.orderedOut += 1; totalOrderedOut += 1; }
    if (outcome === "cooked_loved")   acc.loved += 1;
    if (outcome === "cooked_loved" || outcome === "cooked_fine") totalCooked += 1;
  }

  const dayPatterns = Object.entries(dayAcc).map(([dow, v]) => ({
    day_of_week: Number(dow),
    effortTooHardRate: v.total ? v.tooHard / v.total : 0,
    kidsRefusedRate: v.total ? v.kidsRefused / v.total : 0,
    orderedOutRate: v.total ? v.orderedOut / v.total : 0,
    lovedRate: v.total ? v.loved / v.total : 0,
    sampleSize: v.total,
  })).filter(p => p.sampleSize >= 2);

  // ── Plan execution ──
  const totalCheckins = args.checkins.length;
  const cookThroughRate = (totalCooked + totalOrderedOut) > 0
    ? totalCooked / (totalCooked + totalOrderedOut) : null;
  const effortOverloadRate = totalCheckins ? totalTooMuch / totalCheckins : 0;

  // Swap rate: across cook plan_days
  const cookPlanDays = args.planDays.filter(d => d.meal_mode === "cook");
  const swappedCount = cookPlanDays.filter(d => d.was_swapped === true).length;
  const swapRate = cookPlanDays.length ? swappedCount / cookPlanDays.length : 0;

  // ── Prep tolerance drift ──
  // Look at prep times of cook days that were NOT swapped + had positive check-ins
  // vs prep times of cook days that WERE swapped or had too_hard.
  let acceptedPrepSum = 0, acceptedPrepN = 0;
  let rejectedPrepSum = 0, rejectedPrepN = 0;
  for (const pd of cookPlanDays) {
    if (!pd.prep_time_minutes) continue;
    const checkin = args.checkins.find(c => c.plan_day_id === pd.id);
    const outcome = checkin ? effectiveOutcome(checkin) : null;
    const accepted = !pd.was_swapped && (outcome === "cooked_loved" || outcome === "cooked_fine");
    const rejected = pd.was_swapped || outcome === "too_hard" || outcome === "ordered_out" || outcome === "kids_refused";
    if (accepted) { acceptedPrepSum += pd.prep_time_minutes; acceptedPrepN += 1; }
    else if (rejected) { rejectedPrepSum += pd.prep_time_minutes; rejectedPrepN += 1; }
  }
  let prepToleranceDrift: LearningInsights["prepToleranceDrift"] = null;
  let recommendedMaxPrep: number | null = null;
  if (acceptedPrepN >= 3 || rejectedPrepN >= 3) {
    const avgAccepted = acceptedPrepN ? acceptedPrepSum / acceptedPrepN : null;
    const avgRejected = rejectedPrepN ? rejectedPrepSum / rejectedPrepN : null;
    if (avgAccepted !== null && avgRejected !== null) {
      if (avgRejected - avgAccepted > 8) prepToleranceDrift = "tightening";
      else if (avgAccepted - avgRejected > 8) prepToleranceDrift = "loosening";
      else prepToleranceDrift = "stable";
    } else if (avgAccepted !== null) {
      prepToleranceDrift = "stable";
    } else {
      prepToleranceDrift = "tightening";
    }
    if (avgAccepted !== null) {
      recommendedMaxPrep = Math.round(avgAccepted + 5);
    } else if (avgRejected !== null) {
      recommendedMaxPrep = Math.max(15, Math.round(avgRejected - 10));
    }
  }

  // ── Takeout fidelity (suggested vs different) ──
  type TakeoutAcc = { suggested: number; different: number };
  const takeoutPerDow: Record<number, TakeoutAcc> = {};
  const keeperCounts: Record<string, number> = {};
  const missCounts: Record<string, number> = {};
  let suggestedTotal = 0, differentTotal = 0;

  for (const c of args.checkins) {
    const tags = new Set(c.tags ?? []);
    const isSuggested = tags.has("ordered_suggested");
    const isDifferent = tags.has("ordered_different");
    if (!isSuggested && !isDifferent) continue;
    const pd = dayMap.get(c.plan_day_id);
    if (!pd) continue;
    if (!takeoutPerDow[pd.day_of_week]) takeoutPerDow[pd.day_of_week] = { suggested: 0, different: 0 };
    if (isSuggested) {
      takeoutPerDow[pd.day_of_week].suggested += 1;
      suggestedTotal += 1;
      if (pd.meal_name) keeperCounts[pd.meal_name] = (keeperCounts[pd.meal_name] ?? 0) + 1;
    } else {
      takeoutPerDow[pd.day_of_week].different += 1;
      differentTotal += 1;
      if (pd.meal_name) missCounts[pd.meal_name] = (missCounts[pd.meal_name] ?? 0) + 1;
    }
  }

  // Pull free-text "Ordered: ..." alternative choices from meal_feedback
  const alternativeChoices = args.feedback
    .filter(f => f.meal_name?.startsWith("Ordered: "))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, 8)
    .map(f => f.meal_name.replace(/^Ordered:\s*/, ""));

  const takeoutFidelity = {
    overallSuggestedRate: (suggestedTotal + differentTotal) > 0
      ? suggestedTotal / (suggestedTotal + differentTotal)
      : null,
    sampleSize: suggestedTotal + differentTotal,
    perDay: Object.entries(takeoutPerDow).map(([dow, v]) => ({
      day_of_week: Number(dow),
      suggestedCount: v.suggested,
      differentCount: v.different,
      sampleSize: v.suggested + v.different,
    })).filter(p => p.sampleSize >= 1),
    keepers: Object.entries(keeperCounts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n),
    misses: Object.entries(missCounts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => n),
    alternativeChoices,
  };

  return {
    cuisinesLoved, cuisinesAvoided,
    proteinsLoved, proteinsAvoided,
    dayPatterns,
    cookThroughRate, swapRate, effortOverloadRate,
    prepToleranceDrift, recommendedMaxPrep,
    hardExcludeMeals, softAvoidMeals, lovedMeals, okayOnlyMeals,
    takeoutFidelity,
    totalFeedback: args.feedback.length,
    totalCheckins,
  };
}

// ─── Render insights as a prompt block for the AI ────────────

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function renderInsightsForPrompt(ins: LearningInsights, opts: { savedMealNames?: string[] } = {}): string {
  const lines: string[] = [];
  lines.push("\n📊 LEARNING MODEL — Aggregated signals from this family's history (recent feedback weighted 3×, mid-term 2×, all-time 1×). Use these as soft preferences:");

  if (ins.cuisinesLoved.length || ins.cuisinesAvoided.length) {
    lines.push("\n  CUISINE SENTIMENT:");
    if (ins.cuisinesLoved.length) lines.push(`    ❤️ Loved: ${ins.cuisinesLoved.map(c => `${c.cuisine} (+${c.score})`).join(", ")} → favor these`);
    if (ins.cuisinesAvoided.length) lines.push(`    👎 Avoided: ${ins.cuisinesAvoided.map(c => `${c.cuisine} (${c.score})`).join(", ")} → use sparingly or skip`);
  }

  if (ins.proteinsLoved.length || ins.proteinsAvoided.length) {
    lines.push("\n  PROTEIN SENTIMENT:");
    if (ins.proteinsLoved.length) lines.push(`    ❤️ Loved: ${ins.proteinsLoved.map(p => `${p.protein} (+${p.score})`).join(", ")}`);
    if (ins.proteinsAvoided.length) lines.push(`    👎 Avoided: ${ins.proteinsAvoided.map(p => `${p.protein} (${p.score})`).join(", ")} → minimize or substitute`);
  }

  if (ins.dayPatterns.length) {
    lines.push("\n  DAY-OF-WEEK PATTERNS:");
    for (const p of ins.dayPatterns) {
      const notes: string[] = [];
      if (p.effortTooHardRate > 0.4) notes.push(`feels too hard ${Math.round(p.effortTooHardRate * 100)}% of the time → SIMPLIFY`);
      if (p.kidsRefusedRate > 0.3) notes.push(`kids refuse ${Math.round(p.kidsRefusedRate * 100)}% → kid-friendly required`);
      if (p.orderedOutRate > 0.3) notes.push(`family orders out ${Math.round(p.orderedOutRate * 100)}% → consider takeout`);
      if (p.lovedRate > 0.5) notes.push(`loved ${Math.round(p.lovedRate * 100)}% of the time → keep this rhythm`);
      if (notes.length) lines.push(`    ${DAY_NAMES[p.day_of_week]}: ${notes.join("; ")} (n=${p.sampleSize})`);
    }
  }

  lines.push("\n  EXECUTION SIGNALS:");
  if (ins.cookThroughRate !== null) {
    const pct = Math.round(ins.cookThroughRate * 100);
    lines.push(`    Cook-through rate: ${pct}% — ${pct >= 75 ? "plan calibrated well" : pct >= 50 ? "moderate; simplify further" : "low; plan is too ambitious, drastically simplify"}`);
  }
  if (ins.swapRate > 0) {
    const pct = Math.round(ins.swapRate * 100);
    lines.push(`    Swap rate: ${pct}% of cook meals get swapped${pct > 25 ? " → AI suggestions are missing the mark, lean on saved meals + loved cuisines" : ""}`);
  }
  if (ins.effortOverloadRate > 0.3) {
    lines.push(`    Effort overload: ${Math.round(ins.effortOverloadRate * 100)}% of meals felt too hard → cut average prep time`);
  }
  if (ins.prepToleranceDrift && ins.recommendedMaxPrep) {
    lines.push(`    Prep tolerance: ${ins.prepToleranceDrift} → keep cook nights under ~${ins.recommendedMaxPrep} min`);
  }

  // Takeout fidelity — critical for tuning takeout suggestions
  const tf = ins.takeoutFidelity;
  if (tf.sampleSize >= 1) {
    lines.push("\n  TAKEOUT FIDELITY (did the family order what we suggested?):");
    if (tf.overallSuggestedRate !== null) {
      const pct = Math.round(tf.overallSuggestedRate * 100);
      const verdict = pct >= 70
        ? "your takeout picks are landing — keep this style"
        : pct >= 40
          ? "mixed — try suggestions closer to what they actually order"
          : "your takeout suggestions rarely match what they order — switch the cuisine/restaurant style";
      lines.push(`    Overall: ${pct}% of suggested takeouts were actually ordered (n=${tf.sampleSize}) — ${verdict}`);
    }
    for (const p of tf.perDay) {
      if (p.sampleSize < 2) continue;
      const pct = Math.round((p.suggestedCount / p.sampleSize) * 100);
      const note = pct >= 70
        ? `keep this takeout style on ${DAY_NAMES[p.day_of_week]}s`
        : pct <= 30
          ? `${DAY_NAMES[p.day_of_week]} takeout suggestions keep getting overridden — change the cuisine/restaurant`
          : `mixed results on ${DAY_NAMES[p.day_of_week]} — vary the suggestion`;
      lines.push(`    ${DAY_NAMES[p.day_of_week]}: ${p.suggestedCount}/${p.sampleSize} took the suggestion → ${note}`);
    }
    if (tf.keepers.length) {
      lines.push(`    ✅ Takeout KEEPERS (they actually ordered these): ${tf.keepers.join(", ")} → reuse / suggest variations`);
    }
    if (tf.misses.length) {
      lines.push(`    ❌ Takeout MISSES (suggested but they ordered something else): ${tf.misses.join(", ")} → avoid these for takeout slots`);
    }
    if (tf.alternativeChoices.length) {
      lines.push(`    What they actually ordered instead (recent): ${tf.alternativeChoices.join("; ")} → match this style/cuisine for future takeout suggestions`);
    }
  }

  if (ins.hardExcludeMeals.length) {
    lines.push(`\n  🚫 HARD EXCLUDE (disliked 2+ times in 28d) — never include these or close variations:\n${ins.hardExcludeMeals.map(m => `    - ${m}`).join("\n")}`);
  }
  if (ins.softAvoidMeals.length) {
    lines.push(`  Soft-avoid (disliked once recently): ${ins.softAvoidMeals.slice(0, 8).join(", ")}`);
  }
  if (ins.lovedMeals.length) {
    lines.push(`  ❤️ Loved (recent 90d) — variations welcome: ${ins.lovedMeals.slice(0, 10).join(", ")}`);
  }

  const limited = cuisinesToLimit(ins);
  if (limited.length) {
    lines.push(`\n  🚫 CUISINE LIMIT (hard rule): ${limited.join(", ")} ${limited.length === 1 ? "has" : "have"} not landed well with this family. Use ${limited.length === 1 ? "it" : "each of them"} on AT MOST ONE night this week, counting takeout and dine-out nights. Zero nights is fine.`);
  }
  const skip = okayMealsToSkip(ins, opts.savedMealNames ?? []);
  if (skip.length) {
    lines.push(`\n  🚫 DO NOT REPEAT THIS WEEK (hard rule) — rated only "Okay" and not a saved family favourite:\n${skip.slice(0, 15).map(m => `    - ${m}`).join("\n")}`);
  }

  return lines.join("\n");
}

// ─── Hard learning rules, shared by the prompt and the post-generation check ───

export function normalizeMealName(name: string | null | undefined): string {
  return (name || "").toLowerCase().replace(/^leftover\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** Cuisines that "haven't landed well": at most one night each in a new plan. */
export function cuisinesToLimit(ins: LearningInsights): string[] {
  return ins.cuisinesAvoided.filter((c) => c.score <= CUISINE_NOT_LANDED_SCORE).map((c) => c.cuisine);
}

/** Okay-only meals that must not come back next week; saved family favourites are exempt. */
export function okayMealsToSkip(ins: LearningInsights, savedMealNames: string[]): string[] {
  const saved = new Set(savedMealNames.map(normalizeMealName));
  return ins.okayOnlyMeals.filter((m) => !saved.has(normalizeMealName(m)));
}

type RuleDay = {
  day_of_week: number;
  meal_mode?: string | null;
  meal_name?: string | null;
  cuisine_type?: string | null;
  notes?: string | null;
};

export type LearningFlag = { day_of_week: number; rule: "cuisine_limit" | "okay_repeat"; note: string };

/**
 * Checks a freshly generated week against the hard learning rules, in case the AI ignored them.
 * A night that breaks a rule is never kept silently: it is flagged with a visible note on that
 * dinner so the family can swap it. Kept days (already lived) count towards the cuisine limit
 * but are never touched; saved family favourites are never flagged.
 */
export function enforceLearningRules<T extends RuleDay>(args: {
  newDays: T[];
  keptDays?: RuleDay[];
  insights: LearningInsights;
  savedMealNames: string[];
}): { days: T[]; flags: LearningFlag[] } {
  const saved = new Set(args.savedMealNames.map(normalizeMealName));
  const isSaved = (d: RuleDay) => saved.has(normalizeMealName(d.meal_name));
  const flags: LearningFlag[] = [];
  const countsForLimit = (d: RuleDay) => d.meal_mode !== "leftovers";
  const sameCuisine = (d: RuleDay, cuisine: string) =>
    (d.cuisine_type || "").trim().toLowerCase() === cuisine.trim().toLowerCase();

  for (const cuisine of cuisinesToLimit(args.insights)) {
    const keptNights = (args.keptDays ?? []).filter((d) => countsForLimit(d) && sameCuisine(d, cuisine)).length;
    const candidates = args.newDays
      .filter((d) => countsForLimit(d) && sameCuisine(d, cuisine))
      .sort((a, b) => a.day_of_week - b.day_of_week);
    // The one allowed night goes to a saved favourite first, otherwise to the earliest night.
    const ordered = [...candidates.filter(isSaved), ...candidates.filter((d) => !isSaved(d))];
    ordered.slice(Math.max(0, 1 - keptNights)).forEach((d) => {
      if (isSaved(d)) return;
      flags.push({
        day_of_week: d.day_of_week,
        rule: "cuisine_limit",
        note: `${cuisine} hasn't landed well lately and is already on another night this week. Swap this dinner if you'd rather skip it.`,
      });
    });
  }

  const skip = new Set(okayMealsToSkip(args.insights, args.savedMealNames).map(normalizeMealName));
  for (const d of args.newDays) {
    if (d.meal_mode !== "cook" && d.meal_mode !== "emergency") continue;
    if (!skip.has(normalizeMealName(d.meal_name))) continue;
    if (flags.some((f) => f.day_of_week === d.day_of_week)) continue;
    flags.push({
      day_of_week: d.day_of_week,
      rule: "okay_repeat",
      note: `You rated this one just Okay last time. Swap this dinner if you'd rather not repeat it.`,
    });
  }

  const noteByDay = new Map(flags.map((f) => [f.day_of_week, f.note]));
  const days = args.newDays.map((d) => {
    const note = noteByDay.get(d.day_of_week);
    return note ? { ...d, notes: d.notes ? `${note} ${d.notes}` : note } : d;
  });
  return { days, flags };
}

// ─── Render insights for the user-facing UI card ─────────────

export type UserInsight = {
  icon: "love" | "warn" | "trend" | "info";
  text: string;
};

/** Sentiment at or below this is what "hasn't landed well" means, for the card and the generator alike. */
export const CUISINE_NOT_LANDED_SCORE = -3;

/** How many nights of a plan use each cuisine (lower-cased). */
export function countCuisineNights(days: Array<{ cuisine_type?: string | null }>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const d of days) {
    const key = (d.cuisine_type || "").trim().toLowerCase();
    if (key) counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/**
 * @param planCuisineNights nights per cuisine in the plan the card is shown beside.
 *   The "we'll use it sparingly" line is only shown when that plan has the cuisine on at most one night.
 */
export function renderInsightsForUser(ins: LearningInsights, planCuisineNights: Record<string, number> = {}): UserInsight[] {
  const out: UserInsight[] = [];

  // Cuisine love
  if (ins.cuisinesLoved.length >= 1 && ins.cuisinesLoved[0].score >= 3) {
    const top = ins.cuisinesLoved.slice(0, 2).map(c => c.cuisine).join(" and ");
    out.push({ icon: "love", text: `Your family loves ${top} nights — we'll keep them in rotation.` });
  }

  // Cuisine avoidance
  if (
    ins.cuisinesAvoided.length >= 1 &&
    ins.cuisinesAvoided[0].score <= CUISINE_NOT_LANDED_SCORE &&
    (planCuisineNights[ins.cuisinesAvoided[0].cuisine.trim().toLowerCase()] || 0) < 2
  ) {
    out.push({ icon: "warn", text: `${ins.cuisinesAvoided[0].cuisine} hasn't landed well — we'll use it sparingly.` });
  }

  // Protein avoidance (often more striking for users than cuisine)
  if (ins.proteinsAvoided.length >= 1 && ins.proteinsAvoided[0].score <= -3) {
    out.push({ icon: "warn", text: `${capitalize(ins.proteinsAvoided[0].protein)} dishes have gotten pushback — we're cutting back.` });
  }

  // Protein love
  if (ins.proteinsLoved.length >= 1 && ins.proteinsLoved[0].score >= 4) {
    out.push({ icon: "love", text: `${capitalize(ins.proteinsLoved[0].protein)} meals are reliably popular — leaning into them.` });
  }

  // Hard exclude — explicit
  if (ins.hardExcludeMeals.length > 0) {
    const meal = ins.hardExcludeMeals[0];
    out.push({ icon: "warn", text: `"${meal}" got a thumbs-down twice — pulled from rotation for now.` });
  }

  // Day patterns
  const hardDay = ins.dayPatterns.find(p => p.effortTooHardRate > 0.5);
  if (hardDay) {
    out.push({ icon: "trend", text: `${DAY_NAMES[hardDay.day_of_week]}s tend to feel heavy — picking simpler meals for that day.` });
  }
  const takeoutDay = ins.dayPatterns.find(p => p.orderedOutRate > 0.4);
  if (takeoutDay) {
    out.push({ icon: "trend", text: `You usually order out on ${DAY_NAMES[takeoutDay.day_of_week]} — building that in by default.` });
  }

  // Execution signals
  if (ins.cookThroughRate !== null && ins.cookThroughRate < 0.5 && ins.totalCheckins >= 5) {
    out.push({ icon: "warn", text: `Plans have been a stretch lately — we're trimming cook nights to better fit your week.` });
  } else if (ins.cookThroughRate !== null && ins.cookThroughRate >= 0.8 && ins.totalCheckins >= 5) {
    out.push({ icon: "love", text: `You're cooking ${Math.round(ins.cookThroughRate * 100)}% of planned meals — strong execution.` });
  }

  if (ins.swapRate > 0.3) {
    out.push({ icon: "info", text: `Many AI suggestions are getting swapped — leaning more on your saved meals.` });
  }

  // Takeout fidelity insight
  const tf = ins.takeoutFidelity;
  if (tf.overallSuggestedRate !== null && tf.sampleSize >= 3) {
    const pct = Math.round(tf.overallSuggestedRate * 100);
    if (pct >= 70) {
      out.push({ icon: "love", text: `You actually order our takeout picks ${pct}% of the time — we'll keep that style.` });
    } else if (pct <= 30) {
      out.push({ icon: "trend", text: `You usually order something different than what we suggest — switching to cuisines closer to your real picks.` });
    }
  } else if (tf.keepers.length >= 1 && tf.sampleSize >= 1) {
    out.push({ icon: "love", text: `"${tf.keepers[0]}" was a takeout hit — we'll keep it in rotation.` });
  }

  if (ins.prepToleranceDrift === "tightening" && ins.recommendedMaxPrep) {
    out.push({ icon: "trend", text: `Shorter recipes are working better lately — capping cook times at ~${ins.recommendedMaxPrep} min.` });
  } else if (ins.prepToleranceDrift === "loosening") {
    out.push({ icon: "trend", text: `You've handled longer recipes well — adding a slightly more involved meal where it fits.` });
  }

  // Limit to top 3 so the card stays scannable
  return out.slice(0, 3);
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { computeRealityScore } from "../_shared/realityScore.ts";
import { computeLearningInsights, enforceLearningRules, renderInsightsForPrompt } from "../_shared/learningModel.ts";
import { ensureHouseholdServingsIngredients, normalizeMacros } from "../_shared/nutrition.ts";
import { copyLeftoverSources, settleLeftoverNights } from "../_shared/leftovers.ts";
import { settleNutrition } from "../_shared/nutritionSanity.ts";
import { cleanMealText, MEAL_TEXT_RULES } from "../_shared/mealText.ts";
import { addDaysToDateString, computePlanWeekStart, getMondayForDate, resolveUserLocalDate } from "../_shared/weekDates.ts";
import { decideWeekReplace, resolveTargetWeekStart, restrictSetupToDays } from "../_shared/weekReplace.ts";
import { buildGroceryListFromDays, buildGroceriesAfterReplace } from "../_shared/groceryBuilder.ts";
import { countMalformedIngredients, sanitizeGroceryRow, sanitizeIngredients } from "../_shared/ingredientSanity.ts";
import { billingEnvironmentErrorResponse, billingRequiredResponse, hasBillingAccess, serverBillingEnvironment } from "../_shared/billing-rules.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  let releaseAI: (() => Promise<void>) | undefined;
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    const supabaseClient = createClient(supabaseUrl, supabaseServiceKey);
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();
    if (authError || !user) throw new Error("Unauthorized");

    const { household_id, setup: rawSetup, local_date, timezone, replace_confirmed, environment } = await req.json();
    let setup = rawSetup;
    if (!household_id) throw new Error("household_id required");

    const { data: household } = await supabaseClient
      .from("households")
      .select("*")
      .eq("id", household_id)
      .eq("owner_id", user.id)
      .single();
    if (!household) throw new Error("Household not found");

    let billingEnvironment;
    try {
      billingEnvironment = serverBillingEnvironment(environment);
    } catch (error) {
      const refused = billingEnvironmentErrorResponse(error, corsHeaders);
      if (refused) return refused;
      throw error;
    }
    const { count: priorPlanCount, error: priorPlanError } = await supabaseClient
      .from("weekly_plans")
      .select("id", { count: "exact", head: true })
      .eq("household_id", household_id);
    if (priorPlanError) throw priorPlanError;
    if ((priorPlanCount ?? 0) > 0 && !(await hasBillingAccess(userClient, user.id, billingEnvironment))) {
      return billingRequiredResponse(corsHeaders);
    }

    // Determine week_start from the user's local date (never server UTC).
    // A full-week plan generated on a Monday is for the current week, unless the
    // request explicitly targets next week.
    const isReplan = setup?.is_replan === true;
    const userLocalDate = resolveUserLocalDate(local_date, timezone);
    const currentMonday = getMondayForDate(userLocalDate);
    const monday = resolveTargetWeekStart(
      currentMonday,
      computePlanWeekStart(userLocalDate, { isPartialWeek: setup?.partial_week?.startDay !== undefined, isReplan }),
      setup?.target_week,
      addDaysToDateString,
    );

    // Never silently destroy a week that already has logged dinners.
    const { data: existingPlan } = await supabaseClient
      .from("weekly_plans")
      .select("id")
      .eq("household_id", household_id)
      .eq("week_start", monday)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    let existingPlanDays: any[] = [];
    const loggedDayIdx: number[] = [];
    if (existingPlan) {
      const { data: epd, error: epdError } = await supabaseClient.from("plan_days").select("*").eq("plan_id", existingPlan.id);
      if (epdError) throw epdError;
      existingPlanDays = epd || [];
      const dayIdToDow = new Map<string, number>(existingPlanDays.map((d: any) => [d.id, d.day_of_week]));
      const dayIds = [...dayIdToDow.keys()];
      const weekEnd = addDaysToDateString(monday, 6);
      const [byDate, byDay] = await Promise.all([
        supabaseClient.from("logged_dinners").select("plan_day_id, plan_date").eq("household_id", household_id).gte("plan_date", monday).lte("plan_date", weekEnd),
        dayIds.length
          ? supabaseClient.from("logged_dinners").select("plan_day_id, plan_date").eq("household_id", household_id).in("plan_day_id", dayIds)
          : Promise.resolve({ data: [], error: null } as any),
      ]);
      // Fail closed: if history cannot be read, do not risk deleting it.
      if (byDate.error) throw byDate.error;
      if (byDay.error) throw byDay.error;
      for (const row of [...(byDate.data || []), ...(byDay.data || [])]) {
        if (row.plan_day_id && dayIdToDow.has(row.plan_day_id)) {
          loggedDayIdx.push(dayIdToDow.get(row.plan_day_id)!);
        } else if (row.plan_date) {
          for (let i = 0; i <= 6; i++) if (addDaysToDateString(monday, i) === row.plan_date) loggedDayIdx.push(i);
        }
      }
    }
    let todayIdx = -1;
    for (let i = 0; i <= 13; i++) if (addDaysToDateString(monday, i) === userLocalDate) todayIdx = i;
    const weekDecision = decideWeekReplace({
      existingDays: existingPlanDays.map((d: any) => d.day_of_week),
      loggedDays: loggedDayIdx,
      todayIdx,
      replaceConfirmed: replace_confirmed === true,
      hasExistingPlan: !!existingPlan,
    });
    if (weekDecision.action === "conflict" || weekDecision.action === "nothing_ahead") {
      return new Response(
        JSON.stringify({
          success: false,
          conflict: weekDecision.action === "conflict" ? "week_has_history" : "nothing_left_to_plan",
          week_start: monday,
          logged_count: weekDecision.loggedCount,
        }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    const replaceRest = weekDecision.action === "replace_rest" ? weekDecision : null;
    if (replaceRest) {
      const first = replaceRest.regenerateDays[0];
      setup = {
        ...restrictSetupToDays(setup || {}, replaceRest.regenerateDays),
        partial_week: { startDay: first, dayCount: 7 - first },
      };
    }
    const keptPlanDays = replaceRest
      ? existingPlanDays.filter((d: any) => replaceRest.keepDays.includes(d.day_of_week))
      : [];
    if (lovableApiKey) {
      const allowance = await reserveAI(userClient, "plan");
      if (allowance instanceof Response) return allowance;
      releaseAI = allowance;
    }

    const { data: preferences } = await supabaseClient
      .from("household_preferences")
      .select("*")
      .eq("household_id", household_id)
      .single();

    const isPartialWeek = setup?.partial_week?.startDay !== undefined;
    const householdServings = Math.max(1, (Number(household.num_adults) || 0) + (Number(household.num_children) || 0));

    const { data: context } = await supabaseClient
      .from("weekly_contexts")
      .select("*")
      .eq("household_id", household_id)
      .order("week_start", { ascending: false })
      .limit(1)
      .maybeSingle();

    // Recency-weighted feedback (last 90 days, with 28-day window for "balanced" learning)
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const twentyEightDaysAgo = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString();
    const { data: feedback } = await supabaseClient
      .from("meal_feedback")
      .select("meal_name, feedback, created_at, plan_day_id")
      .eq("household_id", household_id)
      .gte("created_at", ninetyDaysAgo)
      .order("created_at", { ascending: false })
      .limit(150);

    // Tally counts per meal across the recent window
    const mealCounts: Record<string, { loved: number; disliked: number; lastDisliked?: string }> = {};
    for (const f of feedback || []) {
      const key = f.meal_name;
      if (!mealCounts[key]) mealCounts[key] = { loved: 0, disliked: 0 };
      if (f.feedback === "loved") mealCounts[key].loved++;
      if (["kids_refused", "too_hard"].includes(f.feedback as string)) {
        mealCounts[key].disliked++;
        if (!mealCounts[key].lastDisliked) mealCounts[key].lastDisliked = f.created_at;
      }
    }

    // BALANCED LEARNING RULES:
    // - Loved 1+ time in 28d → soft-include (suggest variations)
    // - Disliked 2+ times in 28d → HARD EXCLUDE
    // - Disliked once → soft-avoid
    const lovedMeals = Object.entries(mealCounts)
      .filter(([_, c]) => c.loved > 0)
      .sort((a, b) => b[1].loved - a[1].loved)
      .map(([name]) => name);
    const hardExcludeMeals = Object.entries(mealCounts)
      .filter(([_, c]) => c.disliked >= 2 && c.lastDisliked && c.lastDisliked >= twentyEightDaysAgo)
      .map(([name]) => name);
    const softAvoidMeals = Object.entries(mealCounts)
      .filter(([_, c]) => c.disliked === 1 && !hardExcludeMeals.includes(_))
      .map(([name]) => name);
    const dislikedMeals = [...hardExcludeMeals, ...softAvoidMeals];

    const { data: savedMeals } = await supabaseClient
      .from("saved_meals")
      .select("meal_name, meal_description, include_in_plan, frequency")
      .eq("household_id", household_id)
      .limit(50);

    const { data: carriedMeals } = await supabaseClient
      .from("carried_meals")
      .select("id, meal_name, meal_description, cuisine_type, prep_time_minutes")
      .eq("household_id", household_id)
      .is("used_in_plan_id", null)
      .order("created_at", { ascending: true })
      .limit(10);

    const { data: checkins } = await supabaseClient
      .from("evening_checkins")
      .select("tags, effort_level, outcome, plan_day_id, created_at")
      .eq("household_id", household_id)
      .order("created_at", { ascending: false })
      .limit(60);

    // Pull all plan_days the household has ever had — needed for day-of-week
    // patterns, cuisine/protein sentiment via feedback joins, and swap rate.
    const { data: householdPlanIds } = await supabaseClient
      .from("weekly_plans")
      .select("id")
      .eq("household_id", household_id)
      .order("created_at", { ascending: false })
      .limit(20);
    const planIdList = (householdPlanIds || []).map((p: any) => p.id);
    let allPlanDays: any[] = [];
    if (planIdList.length) {
      const { data: pds } = await supabaseClient
        .from("plan_days")
        .select("id, day_of_week, meal_name, cuisine_type, prep_time_minutes, meal_mode, was_swapped")
        .in("plan_id", planIdList);
      allPlanDays = pds || [];
    }

    // ─── LAYERED LEARNING MODEL ───
    const insights = computeLearningInsights({
      feedback: feedback || [],
      checkins: (checkins || []) as any,
      planDays: allPlanDays as any,
    });
    console.log("[learning-model]", {
      cuisinesLoved: insights.cuisinesLoved,
      cuisinesAvoided: insights.cuisinesAvoided,
      proteinsAvoided: insights.proteinsAvoided,
      cookThrough: insights.cookThroughRate,
      swapRate: insights.swapRate,
      effortOverload: insights.effortOverloadRate,
      drift: insights.prepToleranceDrift,
    });

    // Use insights as the source of truth for hard-exclude/loved going into the prompt
    const lovedMealsFinal = insights.lovedMeals;
    const hardExcludeMealsFinal = insights.hardExcludeMeals;
    const dislikedMealsFinal = [...insights.hardExcludeMeals, ...insights.softAvoidMeals];

    // Backfill old per-day insights for the existing buildPrompt structure
    let checkinInsights: { tags: string[]; effort_level: string | null; day_of_week: number }[] = [];
    if (checkins?.length && allPlanDays.length) {
      const dayMap = new Map(allPlanDays.map((d: any) => [d.id, d]));
      checkinInsights = checkins
        .map((c: any) => ({
          tags: c.tags || [],
          effort_level: c.effort_level,
          day_of_week: (dayMap.get(c.plan_day_id) as any)?.day_of_week ?? -1,
        }))
        .filter((c: any) => c.day_of_week >= 0);
    }

    const savedMealNames = (savedMeals || []).map((m: any) => m.meal_name);
    const learningBlock = renderInsightsForPrompt(insights, { savedMealNames });
    const carriedBlock = carriedMeals?.length
      ? `\nCARRIED FROM LAST WEEK (USE THESE FIRST on cook nights — ingredients were already planned/bought):\n${carriedMeals
          .map((m: any) => `  - "${m.meal_name}"${m.meal_description ? ` (${m.meal_description})` : ""}`)
          .join("\n")}\n`
      : "";
    const prompt =
      buildPrompt(
        household,
        preferences,
        context,
        lovedMealsFinal,
        dislikedMealsFinal,
        hardExcludeMealsFinal,
        savedMeals || [],
        checkinInsights,
        setup,
      ) +
      carriedBlock +
      "\n" +
      learningBlock;

    // Determine which days to generate
    const daysToGenerate = replaceRest
      ? replaceRest.regenerateDays
      : isPartialWeek
      ? Array.from({ length: setup.partial_week.dayCount }, (_, i) => setup.partial_week.startDay + i)
      : [0, 1, 2, 3, 4, 5, 6];

    let planData;

    if (lovableApiKey) {
      const dayCountLabel = isPartialWeek ? `${daysToGenerate.length}-day` : "7-day";
      const systemPrompt = `You are a world-class chef, nutritionist, and family meal strategist.

Your job is to create weekly dinner plans that are realistic, repeatable, and tailored for busy families. Every plan should reduce decision fatigue, save time, and feel like something a real household would actually cook.

CORE PRINCIPLES:

1. REAL-LIFE COOKING FIRST
   Meals must be practical for weeknights. Avoid overly complex or restaurant-style recipes. Prioritize simple techniques, minimal prep, and accessible ingredients.

2. TIME-AWARE PLANNING
   Weeknight meals (Mon-Thu) should require 15–30 minutes of prep. Reserve slightly more involved meals for weekends (Fri-Sun). Never front-load effort at the start of the week.

3. PROTEIN ROTATION
   Rotate between chicken, beef, seafood, vegetarian, pork, and other proteins. NEVER repeat the same protein on consecutive days. No protein should appear more than twice per week.

4. KID-FRIENDLY BALANCE
   If children are present, at least 60% of meals must appeal to both adults and children. Avoid extreme spice or niche ingredients unless explicitly requested. Include familiar formats kids love (tacos, bowls, wraps, pasta).

5. SMART INGREDIENT REUSE
   Deliberately reuse ingredients across multiple meals to reduce grocery complexity and waste. Example: buy cilantro once, use in tacos Tuesday, stir-fry Thursday, garnish Saturday.

6. ENERGY-BASED PLANNING
   Balance effort across the week:
   - Monday: An easy start to the week (simple, comforting)
   - Mid-week: Mix of moderate and easy meals
   - Friday: Fun/celebratory meal (only use takeout if the user requested takeout nights)
   - Weekend: One more involved "project meal" is OK, one easy night
   Only use leftovers, takeout, or dine-out on days the user explicitly chose (when a weekly setup is provided).

7. FLAVOR VARIETY
   Mix cuisines across the week (Mediterranean, Mexican, Asian, American, Indian, etc.). Never cluster the same cuisine on consecutive days. Vary cooking methods (roast, sauté, grill, simmer, bake, stir-fry).

OPTIMIZATION PRIORITIES (in order):
1. Reducing effort and decision fatigue
2. Minimizing grocery complexity (fewer unique ingredients across the week)
3. Increasing likelihood the family actually cooks the meal
4. Nutritional balance

NEVER optimize for novelty or creativity at the cost of practicality.

${MEAL_TEXT_RULES}

LEFTOVER NIGHTS: a meal_mode "leftovers" night must set leftover_source_day to an earlier cook night of the same week and be named "Leftover <that meal's exact name>".

BEHAVIORAL LEARNING: Use ALL check-in data, feedback history, and implicit signals (effort perception, day-of-week patterns, takeout frequency, kid refusal rates) to make each plan smarter than the last.

Every meal must be a REAL, specific recipe with a proper name. Recipes must be detailed enough for a beginner cook to follow.

Return ONLY valid JSON, no markdown.`;
      // The AI occasionally returns broken structured output (JSON fragments glued into ingredient
      // names and amounts). Such a plan is asked for once more before anything is saved.
      for (let attempt = 1; ; attempt++) {
      const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        signal: AbortSignal.timeout(120_000),
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "create_weekly_plan",
                description: `Create a ${dayCountLabel} family meal plan`,
                parameters: {
                  type: "object",
                  properties: {
                    reality_score: { type: "number", description: "0-100 how realistic the plan is" },
                    reality_message: { type: "string", description: "Brief message about the plan's feasibility" },
                    days: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          day_of_week: { type: "number", description: "0=Monday through 6=Sunday" },
                          meal_mode: {
                            type: "string",
                            enum: ["cook", "leftovers", "takeout", "dine_out", "emergency"],
                          },
                          meal_name: { type: "string" },
                          meal_description: { type: "string" },
                          cuisine_type: { type: "string" },
                          prep_time_minutes: { type: "number" },
                          calories: { type: "number" },
                          protein_g: { type: "number" },
                          carbs_g: { type: "number" },
                          fat_g: { type: "number" },
                          fiber_g: { type: "number" },
                          notes: { type: "string" },
                          leftover_source_day: {
                            type: "number",
                            description: "Only for meal_mode leftovers: the day_of_week (0-6) of the EARLIER cook night this week whose food is eaten again",
                          },
                          takeout_budget: { type: "number" },
                          ingredients: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                name: { type: "string" },
                                quantity: { type: "string" },
                                unit: { type: "string" },
                              },
                              required: ["name", "quantity"],
                            },
                          },
                          instructions: {
                            type: "array",
                            items: { type: "string" },
                          },
                        },
                        required: [
                          "day_of_week",
                          "meal_mode",
                          "meal_name",
                          "meal_description",
                          "calories",
                          "protein_g",
                          "carbs_g",
                          "fat_g",
                          "ingredients",
                          "instructions",
                        ],
                      },
                    },
                    grocery_items: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          category: {
                            type: "string",
                            enum: ["produce", "protein", "dairy", "pantry", "frozen", "snacks", "household"],
                          },
                          item_name: { type: "string" },
                          quantity: { type: "string" },
                        },
                        required: ["category", "item_name", "quantity"],
                      },
                    },
                  },
                  required: ["reality_score", "reality_message", "days", "grocery_items"],
                },
              },
            },
          ],
          tool_choice: { type: "function", function: { name: "create_weekly_plan" } },
        }),
      });

      if (!aiResponse.ok) {
        const status = aiResponse.status;
        if (status === 429) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }), {
            status: 429,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        if (status === 402) {
          return new Response(JSON.stringify({ error: "AI credits exhausted. Please add credits." }), {
            status: 402,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        throw new Error(`AI gateway error: ${status}`);
      }

      const aiResult = await aiResponse.json();
      const toolCall = aiResult.choices?.[0]?.message?.tool_calls?.[0];
      let problem = "";
      if (!toolCall) {
        problem = "No tool call returned from AI";
      } else {
        try {
          const parsedPlan = JSON.parse(toolCall.function.arguments);
          const malformed = countMalformedIngredients(parsedPlan?.days);
          // A malformed second answer is still kept: it is cleaned below, which beats no plan.
          if (malformed === 0 || !planData || attempt >= 2) planData = parsedPlan;
          if (malformed > 0) problem = `${malformed} malformed ingredients`;
        } catch {
          problem = "AI returned a plan that could not be read";
        }
      }
      if (!problem) break;
      console.warn(`[generate-meal-plan] AI output failed validation (attempt ${attempt}): ${problem}`);
      if (attempt >= 2) {
        if (!planData?.days) throw new Error(problem);
        break;
      }
      }
    } else {
      planData = generateMockPlan(household, preferences, context, setup, daysToGenerate);
    }

    // Every ingredient is checked before it is scaled, scored or saved: junk that can be removed
    // safely is removed, anything else is dropped. A family never sees raw AI output.
    const sanityReport = { cleaned: 0, dropped: 0, examples: [] as string[] };
    planData.days = (planData.days || []).map((d: any) =>
      Array.isArray(d.ingredients) ? { ...d, ingredients: sanitizeIngredients(d.ingredients, sanityReport) } : d
    );
    if (Array.isArray(planData.grocery_items)) {
      planData.grocery_items = planData.grocery_items.map((g: any) => sanitizeGroceryRow(g)).filter(Boolean);
    }
    if (sanityReport.cleaned || sanityReport.dropped) {
      console.warn("[generate-meal-plan] ingredients cleaned before saving", JSON.stringify(sanityReport));
    }

    // ─── DETERMINISTIC REALITY SCORE ───
    // Recompute the score from real signals — don't trust the AI's self-report.
    const activeContextFlags: string[] = [];
    if (context) {
      for (const k of [
        "newborn_in_house",
        "guests_visiting",
        "sports_week",
        "one_parent_traveling",
        "budget_week",
        "low_cleanup_week",
        "sick_week",
        "high_protein_week",
        "chaotic_week",
      ]) {
        if ((context as any)[k]) activeContextFlags.push(k);
      }
    }
    if (setup?.week_context_tags?.length) {
      for (const t of setup.week_context_tags) if (!activeContextFlags.includes(t)) activeContextFlags.push(t);
    }

    // Compute behavioral signals from the check-ins we already loaded
    let signals: any = undefined;
    if (checkinInsights.length >= 3) {
      const total = checkinInsights.length;
      let tooMuch = 0,
        cooked = 0,
        orderedOut = 0,
        kidsRefused = 0;
      for (const ci of checkinInsights) {
        if (ci.effort_level === "too_much") tooMuch++;
        if (ci.tags.includes("cooked_it")) cooked++;
        if (ci.tags.includes("ordered_out")) orderedOut++;
        if (ci.tags.includes("kids_refused")) kidsRefused++;
      }
      const cookOrOrder = cooked + orderedOut;
      signals = {
        totalCheckins: total,
        effortTooMuchRate: tooMuch / total,
        cookThroughRate: cookOrOrder > 0 ? cooked / cookOrOrder : null,
        kidsRefusedRate: kidsRefused / total,
        orderedOutRate: orderedOut / total,
        dislikedMealsCount: hardExcludeMeals.length + softAvoidMeals.length,
        lovedMealsCount: lovedMeals.length,
      };
    }

    // Normalize every day's ingredients to household servings and compute per-serving macros
    // BEFORE scoring and saving, so recipe view, nutrition, Reality Score, and groceries share one source of truth.
    // Leftover nights are settled first (a valid earlier cook night, or the night becomes a cook night),
    // then names and descriptions are cleaned, so everything after works on the final week.
    const daysToSave = settleLeftoverNights(
      (planData.days || []).filter((d: any) => !replaceRest || replaceRest.regenerateDays.includes(Number(d.day_of_week))) as any[],
      keptPlanDays as any[],
    ).map((d: any) => cleanMealText(d));
    const normalizedCookDays = daysToSave
      .map((d: any) => {
      const isCookable = d.meal_mode === "cook" || d.meal_mode === "emergency";
      const scaledIngredients = isCookable && Array.isArray(d.ingredients) && d.ingredients.length > 0
        ? ensureHouseholdServingsIngredients(d.ingredients, householdServings)
        : (d.ingredients || null);
      const macros = normalizeMacros(
        { calories: d.calories, protein_g: d.protein_g, carbs_g: d.carbs_g, fat_g: d.fat_g, fiber_g: d.fiber_g },
        scaledIngredients,
        isCookable ? householdServings : 1,
      );
      const original = { calories: d.calories, protein_g: d.protein_g, carbs_g: d.carbs_g, fat_g: d.fat_g, fiber_g: d.fiber_g || null };
      // Nutrition that cannot be right is not saved; takeout and eat-out nights never carry any.
      const settled = settleNutrition(d, {
        calories: macros.calories || d.calories,
        protein_g: macros.protein_g || d.protein_g,
        carbs_g: macros.carbs_g || d.carbs_g,
        fat_g: macros.fat_g || d.fat_g,
        fiber_g: macros.fiber_g || d.fiber_g || null,
      }, original);
      if (settled.problems.length) {
        console.warn("[generate-meal-plan] nutrition left empty", JSON.stringify({ meal: d.meal_name, problems: settled.problems, original }));
      }
      return { ...d, ingredients: scaledIngredients, ...settled.macros };
    });
    // Leftover nights reuse their source dinner's per-serving nutrition and ingredients.
    const leftoverReadyDays = copyLeftoverSources(normalizedCookDays as any[], keptPlanDays as any[]);

    // Hard learning rules are checked again here in case the AI ignored the prompt: an extra night of a
    // cuisine that hasn't landed well, or a repeat of an Okay-only meal, is flagged on that dinner.
    const { days: normalizedDays, flags: learningFlags } = enforceLearningRules({
      newDays: leftoverReadyDays as any[],
      keptDays: keptPlanDays as any[],
      insights,
      savedMealNames,
    });
    if (learningFlags.length) console.log("[learning-rules] flagged", learningFlags.map((f) => `${f.day_of_week}:${f.rule}`));

    const computed = computeRealityScore({
      days: [...keptPlanDays, ...normalizedDays].sort((a: any, b: any) => a.day_of_week - b.day_of_week),
      household: {
        num_adults: household.num_adults,
        num_children: household.num_children,
        child_age_bands: household.child_age_bands,
      },
      preferences: preferences || null,
      contextFlags: activeContextFlags,
      signals,
    });
    console.log(
      "[reality-score] computed",
      computed.score,
      "ai-reported",
      planData.reality_score,
      "breakdown",
      computed.internal_breakdown,
    );

    // Always use our deterministic factual message built from the actual plan — never AI self-report.
    const finalMessage = computed.message;

    // Save plan to database
    let newPlan: any;
    if (replaceRest && existingPlan) {
      // Keep the plan row, every day up to today and every logged dinner.
      // Only the days still ahead are removed; check-ins and ratings are never deleted.
      const { data: updatedPlan, error: updateError } = await supabaseClient
        .from("weekly_plans")
        .update({ context_id: context?.id || null, reality_score: computed.score, reality_message: finalMessage })
        .eq("id", existingPlan.id)
        .select()
        .single();
      if (updateError) throw updateError;
      newPlan = updatedPlan;
      const { error: dayDeleteError } = await supabaseClient
        .from("plan_days")
        .delete()
        .eq("plan_id", existingPlan.id)
        .in("day_of_week", replaceRest.regenerateDays);
      if (dayDeleteError) throw dayDeleteError;
      await supabaseClient
        .from("grocery_items")
        .delete()
        .eq("plan_id", existingPlan.id)
        .eq("source", "plan")
        .or("is_checked.is.null,is_checked.eq.false");
    } else {
      // Only reached when the week has no logged dinners (see decideWeekReplace).
      await supabaseClient.from("weekly_plans").delete().eq("household_id", household_id).eq("week_start", monday);

      const { data: insertedPlan, error: planError } = await supabaseClient
        .from("weekly_plans")
        .insert({
          household_id,
          context_id: context?.id || null,
          week_start: monday,
          reality_score: computed.score,
          reality_message: finalMessage,
        })
        .select()
        .single();
      if (planError) throw planError;
      newPlan = insertedPlan;
    }

    const dayInserts = normalizedDays.map((d: any) => ({
        plan_id: newPlan.id,
        day_of_week: d.day_of_week,
        meal_mode: d.meal_mode,
        meal_name: d.meal_name,
        meal_description: d.meal_description,
        cuisine_type: d.cuisine_type || null,
        prep_time_minutes: d.prep_time_minutes || null,
        calories: d.calories ?? null,
        protein_g: d.protein_g ?? null,
        carbs_g: d.carbs_g ?? null,
        fat_g: d.fat_g ?? null,
        fiber_g: d.fiber_g || null,
        notes: d.notes || null,
        takeout_budget: d.takeout_budget || null,
        leftover_source_day: d.leftover_source_day ?? null,
        ingredients: d.ingredients || null,
        instructions: d.instructions || null,
    }));
    await supabaseClient.from("plan_days").insert(dayInserts);

    // Build grocery list directly from the same household-servings ingredients on plan_days
    // When only the rest of the week is replaced, the kept days still need their ingredients.
    let derivedGroceries = buildGroceryListFromDays(dayInserts);
    if (replaceRest) {
      const { data: tickedRows } = await supabaseClient
        .from("grocery_items")
        .select("item_name")
        .eq("plan_id", newPlan.id)
        .eq("source", "plan")
        .eq("is_checked", true);
      derivedGroceries = buildGroceriesAfterReplace(
        keptPlanDays as any[],
        dayInserts,
        (tickedRows || []).map((r: any) => r.item_name),
      );
    }
    const groceriesToInsert = derivedGroceries.length > 0 ? derivedGroceries : (replaceRest ? [] : (planData.grocery_items || []));
    if (groceriesToInsert.length) {
      const groceryInserts = groceriesToInsert.map((g: any) => ({
        plan_id: newPlan.id,
        category: g.category,
        item_name: g.item_name,
        quantity: g.quantity,
      }));
      await supabaseClient.from("grocery_items").insert(groceryInserts);
    }

    // Sync household_preferences.preferred_takeout_frequency to the wizard's latest choice
    if (setup && Array.isArray(setup.takeout_days)) {
      await supabaseClient
        .from("household_preferences")
        .update({ preferred_takeout_frequency: setup.takeout_days.length })
        .eq("household_id", household_id);
    }

    // Mark carried-over meals as used in this new plan
    if (carriedMeals?.length) {
      await supabaseClient
        .from("carried_meals")
        .update({ used_in_plan_id: newPlan.id })
        .in("id", carriedMeals.map((m: any) => m.id));
    }

    // Fire weekly-plan-ready push notification (best effort, non-blocking)
    try {
      await fetch(`${supabaseUrl}/functions/v1/send-push`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${supabaseServiceKey}`,
        },
        body: JSON.stringify({
          user_id: user.id,
          category: "weekly_plan_ready",
          title: "Your weekly plan is ready 🎉",
          body: "Tap to see what's cooking this week.",
          url: "/planner",
        }),
      });
    } catch (pushErr) {
      console.warn("[generate-meal-plan] push notify failed", pushErr);
    }

    return new Response(JSON.stringify({ success: true, plan_id: newPlan.id, flagged_days: learningFlags.map((f) => ({ day_of_week: f.day_of_week, rule: f.rule })) }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-meal-plan error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } finally {
    await releaseAI?.();
  }
});

function buildPrompt(
  household: any,
  prefs: any,
  context: any,
  lovedMeals: string[],
  dislikedMeals: string[],
  hardExcludeMeals: string[],
  savedMeals: { meal_name: string; meal_description: string | null }[],
  checkinInsights: { tags: string[]; effort_level: string | null; day_of_week: number }[],
  setup?: {
    takeout_days?: number[];
    dine_out_days?: number[];
    leftover_days?: number[];
    special_meals?: string[];
    week_intensity?: string;
    locked_saved_meals?: string[];
    saved_meal_day_assignments?: Record<string, number>;
    week_context_tags?: string[];
    partial_week?: { startDay: number; dayCount: number };
  },
) {
  const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const isPartial = setup?.partial_week;
  const planDayCount = isPartial ? isPartial.dayCount : 7;
  const planDayIndices = isPartial
    ? Array.from({ length: isPartial.dayCount }, (_, i) => isPartial.startDay + i)
    : [0, 1, 2, 3, 4, 5, 6];
  const planDayNames = planDayIndices.map((i) => dayNames[i]);

  const parts = [];

  // ── Core request ──
  if (isPartial) {
    parts.push(
      `Create a ${planDayCount}-day dinner meal plan for a family of ${household.num_adults} adults and ${household.num_children} children.`,
    );
    parts.push(
      `IMPORTANT: This is a SHORT PARTIAL-WEEK plan. Only generate meals for these ${planDayCount} days: ${planDayNames.join(", ")} (day_of_week values: ${planDayIndices.join(", ")}).`,
    );
    parts.push(
      `SHORT-WEEK GUIDELINES: Prioritize quick, easy meals. Keep prep times under 20 minutes where possible. Favor simple, one-pan/one-pot recipes. The goal is low commitment and immediate usefulness.`,
    );
  } else {
    parts.push(
      `Create a 7-day dinner meal plan for a family of ${household.num_adults} adults and ${household.num_children} children.`,
    );
  }

  // ── Family composition context ──
  if (household.child_age_bands?.length) {
    parts.push(`Children ages: ${household.child_age_bands.join(", ")}.`);
    const hasInfants = household.child_age_bands.some((b: string) => b.includes("0–1") || b.toLowerCase().includes("infant"));
    const hasToddlers = household.child_age_bands.some((b: string) => b.includes("1–3") || b.toLowerCase().includes("toddler"));
    const hasPreschool = household.child_age_bands.some((b: string) => b.includes("3–5") || b.toLowerCase().includes("preschool"));
    const hasSchoolAge = household.child_age_bands.some((b: string) => b.includes("5–10") || b.includes("10–13") || b.toLowerCase().includes("school") || b.toLowerCase().includes("preteen"));
    const hasTeens = household.child_age_bands.some((b: string) => b.includes("13–18") || b.toLowerCase().includes("teen"));
    if (hasInfants || hasToddlers)
      parts.push(
        `⚠️ Family has infants/toddlers. Keep spice mild (serve any heat on the side), use soft easy-to-chew textures and finely diced/shredded meats, avoid choking hazards (whole grapes, nuts, popcorn, tough meats), and size portions for little appetites.`,
      );
    if (hasPreschool)
      parts.push(
        `Preschool-age children present — keep flavors mild and approachable, and include fun hands-on or deconstructed meals (tacos, build-your-own bowls, mini pizzas).`,
      );
    if (hasSchoolAge)
      parts.push(
        `School-age/preteen children present — include familiar, satisfying family staples with balanced veggies and protein.`,
      );
    if (hasTeens)
      parts.push(`Teenagers present — ensure generous portions and include higher-calorie/protein options.`);
  }
  if (household.num_children > 0 && !household.child_age_bands?.length) {
    parts.push(
      `Family has ${household.num_children} children — ensure most meals are kid-friendly or have easy kid-adaptations.`,
    );
  }

  // ── Weekly setup preferences (user-selected for this specific plan) ──
  if (setup) {
    if (setup.takeout_days?.length) {
      parts.push(
        `\n🛍️ TAKEOUT NIGHTS (user-selected, MANDATORY): ${setup.takeout_days.map((d: number) => dayNames[d]).join(", ")}. These days MUST be meal_mode "takeout". For takeout days, suggest a specific cuisine or restaurant type (e.g., "Thai Takeout", "Pizza Delivery") — not just "Takeout".`,
      );
    } else {
      parts.push(
        `\n🚫 NO TAKEOUT NIGHTS (user-selected, MANDATORY): The user chose 0 takeout nights. Do NOT assign meal_mode "takeout" to ANY day (including Friday).`,
      );
    }
    if (setup.dine_out_days?.length) {
      parts.push(
        `\n🍽️ DINE OUT NIGHTS (user-selected, MANDATORY): ${setup.dine_out_days.map((d: number) => dayNames[d]).join(", ")}. These days MUST be meal_mode "dine_out". Suggest a specific restaurant type or cuisine experience (e.g., "Italian Bistro Night", "Family Sushi Dinner"). Include an estimated calorie count and budget. Do NOT include ingredients or cooking instructions for dine-out nights.`,
      );
    } else {
      parts.push(
        `\n🚫 NO DINE-OUT NIGHTS (user-selected, MANDATORY): The user chose 0 dine-out nights. Do NOT assign meal_mode "dine_out" to ANY day.`,
      );
    }
    if (setup.leftover_days?.length) {
      parts.push(
        `♻️ LEFTOVER NIGHTS (user-selected, MANDATORY): ${setup.leftover_days.map((d: number) => dayNames[d]).join(", ")}. These days MUST be meal_mode "leftovers". Each one reuses a dinner cooked EARLIER in the same week: set leftover_source_day to that cook night's day_of_week and name it "Leftover <that meal's exact name>". Never invent a new dish or a remix for a leftover night.`,
      );
    } else {
      parts.push(
        `🚫 NO LEFTOVER NIGHTS (user-selected, MANDATORY): The user chose 0 leftover nights. Do NOT assign meal_mode "leftovers" to ANY day.`,
      );
    }

    // Special meals — these are HIGH PRIORITY user requests
    if (setup.special_meals?.length) {
      parts.push(
        `\n⭐ SPECIAL MEAL REQUESTS — The user specifically asked for these meals this week. These MUST appear in the plan:\n${setup.special_meals.map((m: string) => `  - "${m}" → MUST be included as a cook night. Create a complete recipe with ingredients and instructions for this meal. If it's vague (e.g., "taco night"), interpret it as a specific recipe (e.g., "Beef Street Tacos with Cilantro-Lime Slaw").`).join("\n")}`,
      );
    }

    // Locked saved meals — even higher priority
    if (setup.locked_saved_meals?.length) {
      const assignments = setup.saved_meal_day_assignments || {};
      parts.push(
        `\n🔒 LOCKED SAVED MEALS — The user hand-picked these from their saved meals. These MUST appear in the plan, no exceptions:`,
      );
      for (const m of setup.locked_saved_meals) {
        const dayIdx = assignments[m];
        if (dayIdx !== undefined) {
          parts.push(
            `  - "${m}" → MUST appear on ${dayNames[dayIdx]} with meal_mode "cook". This is a hard constraint.`,
          );
        } else {
          parts.push(`  - "${m}" → MUST appear on any available cook day.`);
        }
      }
    }

    if (setup.week_intensity) {
      const intensityMap: Record<string, string> = {
        relaxed:
          "\n🧘 RELAXED WEEK — User has more time to cook. Include 1-2 more elaborate meals (stews, slow-cook, multi-step recipes). Prep times up to 60 minutes are acceptable.",
        normal: "\n⚖️ NORMAL WEEK — Balanced mix. Most meals 20-35 minutes prep. One more ambitious meal is fine.",
        busy: "\n⚡ BUSY WEEK — User is very busy. ALL cook meals should be under 25 minutes prep. Favor sheet-pan, stir-fry, instant pot, one-pot meals. No multi-step or fussy recipes.",
      };
      parts.push(intensityMap[setup.week_intensity] || "");
    }

    if (setup.week_context_tags?.length) {
      const contextLabels: Record<string, string> = {
        chaotic_week: "chaotic week → maximize convenience, no-fuss meals, freezer-friendly",
        budget_week:
          "budget-tight → use affordable proteins (chicken thighs, beans, eggs, ground turkey), pantry staples, seasonal produce",
        sports_week: "sports week → high energy, extra carbs, post-practice quick meals",
        guests_visiting: "guests visiting → crowd-pleasers, shareable dishes, slightly more impressive presentation",
        one_parent_traveling: "solo parenting → simpler meals, less cleanup, kid-focused",
        low_cleanup_week: "low-cleanup → one-pot, sheet-pan, or foil-packet meals only",
        sick_week: "sick week → comfort food, soups, easy on the stomach, nourishing",
        high_protein_week: "high-protein → every meal should have 30g+ protein per serving",
        newborn_in_house: "newborn at home → absolute minimum effort, freezer meals, 15-min max prep",
      };
      const activeContexts = setup.week_context_tags.map((t: string) => contextLabels[t] || t);
      parts.push(
        `\n🏷️ WEEKLY CONTEXT — Adapt ALL meals to these conditions:\n${activeContexts.map((c) => `  - ${c}`).join("\n")}`,
      );
    }
  }

  // ── Household food preferences (from onboarding) ──
  if (prefs) {
    parts.push(`\n--- HOUSEHOLD PREFERENCES (from profile — apply to every plan) ---`);
    if (prefs.cuisines_liked?.length) {
      parts.push(
        `PREFERRED CUISINES: ${prefs.cuisines_liked.join(", ")}. ONLY use these cuisines for cook nights. Do NOT use any cuisine outside this list unless no other option fits.`,
      );
    }
    if (prefs.cuisines_disliked?.length) {
      parts.push(`AVOID CUISINES: ${prefs.cuisines_disliked.join(", ")}. Do NOT use these cuisines at all.`);
    }
    if (prefs.dietary_preferences?.length) {
      parts.push(
        `DIETARY REQUIREMENTS: ${prefs.dietary_preferences.join(", ")}. ALL meals MUST comply with these dietary preferences.`,
      );
    }
    if (prefs.allergies?.length) {
      parts.push(
        `🚨 ALLERGIES (CRITICAL — SAFETY): ${prefs.allergies.join(", ")}. NEVER include these allergens in any meal, ingredient, or sauce. Double-check every ingredient.`,
      );
    }
    if (prefs.foods_to_avoid?.length) {
      parts.push(
        `🚫 FOODS TO AVOID: ${prefs.foods_to_avoid.join(", ")}. The family does not eat these — never include them as a main ingredient or significant component.`,
      );
    }
    if (prefs.weekly_grocery_budget) {
      parts.push(
        `💰 Weekly grocery budget: $${prefs.weekly_grocery_budget}. Keep total grocery list cost reasonable within this budget.`,
      );
    }
    if (prefs.grocery_store) {
      parts.push(
        `🏪 PREFERRED GROCERY STORE: ${prefs.grocery_store}. When suggesting ingredients, prefer items and brands commonly available at this store. Tailor the grocery list to what this store typically carries.`,
      );
    }
    if (prefs.cooking_time_tolerance) {
      const toleranceMap: Record<string, string> = {
        minimal: "⏱️ Cooking time: MINIMAL (15 min max). Every meal must be ultra-quick.",
        low: "⏱️ Cooking time: LOW (30 min max). Keep all meals fast and simple.",
        medium: "⏱️ Cooking time: MEDIUM (up to 45 min). Standard family cooking times.",
        high: "⏱️ Cooking time: HIGH (60+ min OK). This family enjoys cooking — include some ambitious recipes.",
      };
      parts.push(
        toleranceMap[prefs.cooking_time_tolerance] || `Cooking time tolerance: ${prefs.cooking_time_tolerance}.`,
      );
    }
    // Only fall back to preferences takeout frequency when NO wizard setup object was sent at all.
    if (!setup && prefs.preferred_takeout_frequency) {
      parts.push(`Default takeout frequency: ${prefs.preferred_takeout_frequency} night(s) per week.`);
    }
    if (prefs.health_goal && prefs.health_goal !== "Balanced family eating") {
      const goalMap: Record<string, string> = {
        "Lose weight":
          "🎯 Health goal: Weight loss — favor lean proteins, vegetables, lower-calorie meals (400-550 cal per serving).",
        "Gain weight":
          "🎯 Health goal: Weight gain — include calorie-dense, nutrient-rich meals (600-800 cal per serving).",
        "Higher protein":
          "🎯 Health goal: Higher protein — every meal should have 30g+ protein per serving. Include beans, chicken, fish, eggs, tofu.",
        Maintain: "🎯 Health goal: Maintain weight — balanced 500-650 cal per serving.",
      };
      parts.push(goalMap[prefs.health_goal] || `Health goal: ${prefs.health_goal}.`);
    }
  }

  // ── Weekly context from DB ──
  if (context) {
    const active = [];
    if (context.newborn_in_house) active.push("newborn in house");
    if (context.guests_visiting) active.push("guests visiting");
    if (context.sports_week) active.push("sports week");
    if (context.one_parent_traveling) active.push("one parent traveling");
    if (context.budget_week) active.push("budget-tight");
    if (context.low_cleanup_week) active.push("low-cleanup");
    if (context.sick_week) active.push("sick week");
    if (context.high_protein_week) active.push("high-protein");
    if (context.chaotic_week) active.push("chaotic week");
    if (active.length) parts.push(`Additional stored context flags: ${active.join("; ")}.`);
  }

  // ── Historical data (balanced learning: 28-90 day window) ──
  if (lovedMeals.length) {
    parts.push(
      `\n❤️ LOVED MEALS (recent feedback) — consider re-introducing 1-2 of these or close variations: ${lovedMeals.slice(0, 12).join(", ")}.`,
    );
  }
  if (hardExcludeMeals.length) {
    parts.push(
      `\n🚫 HARD EXCLUDE — Family disliked these 2+ times in the last 28 days. DO NOT include these meals OR very similar dishes (same protein + cooking method + cuisine combination):\n${hardExcludeMeals.map((m) => `  - ${m}`).join("\n")}`,
    );
  }
  const softAvoid = dislikedMeals.filter((m) => !hardExcludeMeals.includes(m));
  if (softAvoid.length) {
    parts.push(
      `\n👎 SOFT AVOID — Disliked once recently. Skip exact repeats; close variations are OK if there's a meaningful change: ${softAvoid.slice(0, 10).join(", ")}.`,
    );
  }

  // ── Saved meals with frequency ──
  if (savedMeals.length) {
    const includedMeals = savedMeals.filter((m: any) => m.include_in_plan !== false);
    if (includedMeals.length) {
      const frequencyLabel: Record<string, string> = {
        every_week: "MUST include every week — this is a family staple",
        every_other_week: "include roughly every other week",
        once_a_month: "include about once a month",
        occasionally: "include occasionally when it fits",
      };
      parts.push(
        `\n📋 SAVED FAMILY MEALS — These are meals the family has explicitly saved and wants in their rotation. Respect their frequency preferences:`,
      );
      for (const m of includedMeals) {
        const desc = m.meal_description ? ` — "${m.meal_description}"` : "";
        const freq = frequencyLabel[(m as any).frequency] || "include when possible";
        parts.push(`  - ${m.meal_name}${desc} → ${freq}`);
      }

      const mustInclude = includedMeals.filter((m: any) => m.frequency === "every_week");
      if (mustInclude.length) {
        parts.push(
          `\n⚠️ MANDATORY: These meals MUST appear this week: ${mustInclude.map((m: any) => `"${m.meal_name}"`).join(", ")}. Failing to include them will result in a bad plan.`,
        );
      }
    }
  }

  // ── Check-in behavioral insights (implicit + explicit signals) ──
  if (checkinInsights.length > 0) {
    parts.push(
      `\n📊 BEHAVIORAL DATA — Recent evening check-ins. YOUR ADVANTAGE IS HERE — use these signals to adapt the plan intelligently:`,
    );

    const dayPatterns: Record<
      number,
      { tags: Record<string, number>; effortTooMuch: number; effortEasy: number; total: number }
    > = {};
    const globalTags: Record<string, number> = {};
    let totalEffortTooMuch = 0;
    let totalEffortEasy = 0;

    for (const ci of checkinInsights) {
      if (!dayPatterns[ci.day_of_week]) {
        dayPatterns[ci.day_of_week] = { tags: {}, effortTooMuch: 0, effortEasy: 0, total: 0 };
      }
      const dp = dayPatterns[ci.day_of_week];
      dp.total++;
      if (ci.effort_level === "too_much") {
        dp.effortTooMuch++;
        totalEffortTooMuch++;
      }
      if (ci.effort_level === "easy") {
        dp.effortEasy++;
        totalEffortEasy++;
      }
      for (const tag of ci.tags) {
        dp.tags[tag] = (dp.tags[tag] || 0) + 1;
        globalTags[tag] = (globalTags[tag] || 0) + 1;
      }
    }

    // Per-day behavioral signals
    parts.push(`\n  EXPLICIT SIGNALS (user-reported per day):`);
    for (const [dayIdx, pattern] of Object.entries(dayPatterns)) {
      const dayName = dayNames[Number(dayIdx)];
      const notes: string[] = [];
      if (pattern.effortTooMuch > 0) notes.push(`felt too hard ${pattern.effortTooMuch}x → SIMPLIFY this day`);
      if (pattern.effortEasy > 0)
        notes.push(`felt easy ${pattern.effortEasy}x → this day can handle moderate complexity`);
      if (pattern.tags["kids_refused"] > 0)
        notes.push(`kids refused ${pattern.tags["kids_refused"]}x → kid-friendly REQUIRED`);
      if (pattern.tags["ordered_out"] > 0)
        notes.push(`ordered out ${pattern.tags["ordered_out"]}x → consider making this a takeout night`);
      if (pattern.tags["easy_win"] > 0) notes.push(`easy win ${pattern.tags["easy_win"]}x → keep it simple`);
      if (pattern.tags["everyone_liked"] > 0)
        notes.push(`everyone liked ${pattern.tags["everyone_liked"]}x → this style works`);
      if (pattern.tags["great_leftovers"] > 0) notes.push(`good leftovers → cook extra the day before`);
      if (pattern.tags["not_again"] > 0)
        notes.push(`said "not again" ${pattern.tags["not_again"]}x → avoid similar meals`);
      if (pattern.tags["cooked_it"] > 0) notes.push(`actually cooked ${pattern.tags["cooked_it"]}x`);
      if (notes.length) parts.push(`    ${dayName}: ${notes.join("; ")} (${pattern.total} data points)`);
    }

    // Implicit pattern detection
    const totalCheckins = checkinInsights.length;
    parts.push(`\n  IMPLICIT PATTERNS (derived — use to shape the whole plan):`);

    if (totalEffortTooMuch > totalCheckins * 0.3) {
      parts.push(
        `    ⚠️ EFFORT OVERLOAD: ${Math.round((totalEffortTooMuch / totalCheckins) * 100)}% of meals felt too hard → reduce average prep time by 25%, favor one-pan/one-pot meals`,
      );
    }
    if (totalEffortEasy > totalCheckins * 0.5) {
      parts.push(
        `    ✅ EFFORT COMFORT: Family handles easy meals well → can introduce 1-2 moderately challenging meals on weekends`,
      );
    }
    if (globalTags["ordered_out"] > totalCheckins * 0.3) {
      parts.push(
        `    📦 HIGH TAKEOUT TENDENCY: Family orders out ${Math.round(((globalTags["ordered_out"] || 0) / totalCheckins) * 100)}% of the time → add extra takeout/easy nights, reduce cook nights`,
      );
    }
    if (globalTags["kids_refused"] > totalCheckins * 0.25) {
      parts.push(
        `    👶 KID RESISTANCE PATTERN: Kids refuse ${Math.round(((globalTags["kids_refused"] || 0) / totalCheckins) * 100)}% of meals → increase kid-friendly ratio to 80%+, avoid unfamiliar flavors`,
      );
    }
    if (globalTags["easy_win"] > totalCheckins * 0.3) {
      parts.push(
        `    ⭐ EASY WINS VALUED: Family thrives on simple meals → keep 70%+ of cook nights under 25 min prep`,
      );
    }
    if (globalTags["everyone_liked"] > totalCheckins * 0.4) {
      parts.push(
        `    ❤️ HIGH SATISFACTION: Family generally enjoys their meals → current difficulty level is good, maintain it`,
      );
    }
    if (globalTags["cooked_it"] && globalTags["ordered_out"]) {
      const cookRate = Math.round(
        (globalTags["cooked_it"] / (globalTags["cooked_it"] + globalTags["ordered_out"])) * 100,
      );
      parts.push(
        `    📊 COOK-THROUGH RATE: ${cookRate}% — ${cookRate > 70 ? "strong execution, plan is calibrated well" : cookRate > 50 ? "moderate — simplify further to improve follow-through" : "low — plan is likely too ambitious, drastically simplify"}`,
      );
    }
  }

  // ── Recipe quality requirements ──
  parts.push(`
--- RECIPE QUALITY REQUIREMENTS ---

MEAL NAMES: Use specific, appetizing recipe names that make families excited to cook.
  ✅ "Honey-Garlic Chicken Thighs with Roasted Broccoli", "One-Pot Creamy Tuscan Sausage Pasta"
  ❌ "Chicken Dinner", "Pasta", "Fish and Veggies"

MEAL DESCRIPTIONS: 1-2 sentences — key flavors, what makes it appealing, and why it works for this day of the week.

SMART INGREDIENT OVERLAP: Actively plan ingredient reuse across meals. Note in the meal description when ingredients overlap (e.g., "Uses the same cilantro and lime from Tuesday's tacos").

VARIETY RULES:
  - Never repeat the same primary protein on consecutive days
  - Vary cooking methods across the week
  - Mix cuisines — don't cluster same cuisine on consecutive days
  - Include at least one vegetable-forward meal per week
  - Balance rich/indulgent meals with lighter ones
  - Monday should be the easiest meal of the week

INGREDIENTS: Quantities MUST be for the FULL HOUSEHOLD (${Math.max(1, (Number(household.num_adults) || 0) + (Number(household.num_children) || 0))} servings total — ${household.num_adults} adults and ${household.num_children} children). Practical family-sized quantities:
  ✅ For 3 servings: "12" oz ground beef (or "0.75" lb), "7.5" oz spaghetti pasta, "1.5" cups marinara, "2" tbsp olive oil
  Include ALL ingredients — don't skip seasonings, oils, or garnishes
  Group: proteins first, then produce, then pantry/seasonings

INSTRUCTIONS: 6-10 detailed steps:
  1. Start with ingredient prep (dice, mince, slice — specify sizes)
  2. Include exact temperatures ("Preheat oven to 425°F")
  3. Include cooking times ("Sauté 3-4 minutes until golden")
  4. Include sensory cues ("until onions are translucent", "internal temp 165°F")
  5. End with plating/serving suggestions
  6. Note what can be prepped ahead if relevant

NUTRITION: Calculate PER SINGLE SERVING by SUMMING each ingredient's contribution.
  ⚠️ Do NOT guess a round number. Add up actual ingredient macros, then divide by servings if the recipe makes more than one.

  Reference values (cooked, per 100g unless noted):
    • Chicken breast: 165 cal, 31g protein, 0g carbs, 3.6g fat
    • Chicken thigh (skinless): 209 cal, 26g protein, 0g carbs, 11g fat
    • Ground beef 85/15: 250 cal, 26g protein, 0g carbs, 17g fat
    • Salmon: 208 cal, 22g protein, 0g carbs, 13g fat
    • Eggs (1 large, ~50g): 72 cal, 6g protein, 0.4g carbs, 5g fat
    • Tofu firm: 144 cal, 17g protein, 3g carbs, 9g fat
    • Canned chickpeas/beans (drained): 120 cal, 7g protein, 20g carbs, 2g fat, 7g fiber
    • Lentils cooked: 116 cal, 9g protein, 20g carbs, 0.4g fat, 8g fiber
    • Cooked rice: 130 cal, 2.7g protein, 28g carbs, 0.3g fat
    • Cooked pasta: 158 cal, 6g protein, 31g carbs, 1g fat
    • Bread (1 slice ~30g): 80 cal, 3g protein, 15g carbs, 1g fat
    • Cheese (cheddar): 400 cal, 25g protein, 1g carbs, 33g fat
    • Greek yogurt (plain, full-fat): 97 cal, 9g protein, 4g carbs, 5g fat
    • Olive oil (1 tbsp ~14g): 120 cal, 0g protein, 0g carbs, 14g fat
    • Butter (1 tbsp ~14g): 100 cal, 0g protein, 0g carbs, 11g fat
    • Most vegetables: ~25-50 cal, 1-3g protein, 5-10g carbs per 100g
  Conversions: 1 oz ≈ 28g. So 5 oz chicken breast ≈ 140g ≈ 43g protein. 7.5 oz canned chickpeas ≈ 210g ≈ 15g protein + 14g fiber.

  Sanity check before returning:
    • A meal with 5+ oz of meat/fish AND a legume/grain side should have 35g+ protein.
    • A meal with 5-6 oz lean meat alone should have 30-40g protein.
    • If your protein number is under 25g but the recipe contains ≥4 oz meat OR ≥4 oz legumes + dairy, RECALCULATE.
  Realistic dinner ranges: 400-750 calories, protein 20-50g (meat-based) or 15-30g (vegetarian).
  Always include fiber_g.

GROCERY LIST:
  - COMBINE duplicate ingredients across meals (this is critical for ingredient reuse strategy)
  - Use realistic family-sized quantities
  - Categorize: produce, protein, dairy, pantry, frozen, snacks
  - Skip pantry staples families always have (salt, pepper, basic oil) unless in ingredients`);

  // ── Leftover policy (only when no setup object was sent) ──
  if (!setup) {
    parts.push(`\nInclude at least 1 leftover night reusing a previous cooked meal.`);
  }

  // ── Reality score ──
  parts.push(`
REALITY SCORE (0-100): How achievable is this plan for THIS specific family?
  90-100: Very easy week — lots of quick meals, minimal effort
  70-89: Realistic — good balance of cooking and convenience
  50-69: Ambitious — some challenging meals, might feel like a lot
  Below 50: Likely unsustainable

Factor in: cook nights vs convenience, prep times vs tolerance, weekly context, family composition, behavioral patterns (cook-through rate, effort perception, kid acceptance).
Include a reality_message that's warm and specific — e.g., "Monday and Wednesday are your easiest nights. Thursday's salmon is slightly more involved but worth it."`);

  if (isPartial) {
    parts.push(
      `\n🔴 FINAL REMINDER: Generate EXACTLY ${planDayCount} days with day_of_week values: ${planDayIndices.join(", ")}. Do NOT generate days outside this range.`,
    );
  }

  return parts.join("\n");
}

function generateMockPlan(household: any, prefs: any, context: any, setup?: any, daysToGenerate?: number[]) {
  const isHard =
    context?.newborn_in_house || context?.chaotic_week || context?.sick_week || setup?.week_intensity === "busy";
  const hasSetup = !!setup;
  const takeoutDays = new Set<number>(setup?.takeout_days || []);
  const dineOutDays = new Set<number>(setup?.dine_out_days || []);
  const leftoverDays = new Set<number>(setup?.leftover_days || []);
  const takeoutCount = hasSetup ? takeoutDays.size : (prefs?.preferred_takeout_frequency ?? 1);
  const activeDays = daysToGenerate || [0, 1, 2, 3, 4, 5, 6];
  const isPartial = activeDays.length < 7;

  const meals = isPartial
    ? [
        {
          name: "15-Min Quesadillas",
          desc: "Quick cheesy quesadillas with salsa and sour cream",
          cuisine: "Mexican",
          prep: 15,
          cal: 480,
          p: 22,
          c: 42,
          f: 24,
        },
        {
          name: "Chicken Stir-Fry",
          desc: "Quick chicken and veggie stir-fry with rice",
          cuisine: "Chinese",
          prep: 18,
          cal: 540,
          p: 34,
          c: 52,
          f: 19,
        },
        {
          name: "Grilled Cheese & Tomato Soup",
          desc: "Comfort classic for easy nights",
          cuisine: "American",
          prep: 12,
          cal: 450,
          p: 16,
          c: 48,
          f: 22,
        },
        {
          name: "One-Pot Pasta",
          desc: "Everything cooks in one pot — minimal cleanup",
          cuisine: "Italian",
          prep: 18,
          cal: 520,
          p: 18,
          c: 68,
          f: 20,
        },
      ]
    : [
        {
          name: "One-Pot Pasta Primavera",
          desc: "Quick veggie pasta with garlic bread",
          cuisine: "Italian",
          prep: 25,
          cal: 520,
          p: 18,
          c: 68,
          f: 20,
        },
        {
          name: "Sheet Pan Chicken Fajitas",
          desc: "Seasoned chicken with peppers and tortillas",
          cuisine: "Mexican",
          prep: 30,
          cal: 580,
          p: 35,
          c: 45,
          f: 22,
        },
        {
          name: "Teriyaki Salmon Bowl",
          desc: "Glazed salmon over rice with steamed broccoli",
          cuisine: "Japanese",
          prep: 25,
          cal: 610,
          p: 38,
          c: 55,
          f: 24,
        },
        {
          name: "Turkey Taco Night",
          desc: "Ground turkey tacos with all the fixings",
          cuisine: "Mexican",
          prep: 20,
          cal: 490,
          p: 32,
          c: 42,
          f: 18,
        },
        {
          name: "Chicken Stir-Fry",
          desc: "Quick chicken and veggie stir-fry with rice",
          cuisine: "Chinese",
          prep: 20,
          cal: 540,
          p: 34,
          c: 52,
          f: 19,
        },
        {
          name: "Spaghetti Bolognese",
          desc: "Classic family meat sauce with pasta",
          cuisine: "Italian",
          prep: 35,
          cal: 620,
          p: 30,
          c: 72,
          f: 22,
        },
        {
          name: "Grilled Cheese & Tomato Soup",
          desc: "Comfort classic for easy nights",
          cuisine: "American",
          prep: 15,
          cal: 450,
          p: 16,
          c: 48,
          f: 22,
        },
      ];

  // If special meals requested, swap them in
  const specialMeals = setup?.special_meals || [];
  for (let si = 0; si < specialMeals.length && si < meals.length; si++) {
    meals[si] = { ...meals[si], name: specialMeals[si], desc: `Family request: ${specialMeals[si]}` };
  }

  const days = [];
  let cookIdx = 0;

  for (const i of activeDays) {
    let mode = "cook";
    if (takeoutDays.has(i)) {
      mode = "takeout";
    } else if (dineOutDays.has(i)) {
      mode = "dine_out";
    } else if (leftoverDays.has(i)) {
      mode = "leftovers";
    } else if (!hasSetup && !isPartial && i === 4 && takeoutCount >= 1) {
      mode = "takeout";
    } else if (!hasSetup && !isPartial && i === 2) {
      mode = "leftovers";
    } else if (!hasSetup && isHard && cookIdx === 1) {
      mode = "emergency";
    }

    const meal = meals[cookIdx % meals.length];

    days.push({
      day_of_week: i,
      meal_mode: mode,
      meal_name:
        mode === "takeout"
          ? "Pizza Night"
          : mode === "dine_out"
            ? "Family Italian Dinner"
            : mode === "leftovers"
              ? `Leftover ${meals[(cookIdx - 1 + meals.length) % meals.length].name}`
              : mode === "emergency"
                ? "Frozen Pizza + Salad"
                : meal.name,
      meal_description:
        mode === "takeout"
          ? "Order from your favorite local spot"
          : mode === "dine_out"
            ? "Enjoy a relaxed dinner out with the family"
            : mode === "leftovers"
              ? "Use up what's in the fridge"
              : mode === "emergency"
                ? "Quick freezer meal for hectic nights"
                : meal.desc,
      cuisine_type: mode === "takeout" ? "Various" : mode === "dine_out" ? "Italian" : meal.cuisine,
      prep_time_minutes:
        mode === "cook" ? (isHard || isPartial ? Math.min(meal.prep, 20) : meal.prep) : mode === "emergency" ? 10 : 0,
      calories: mode === "takeout" ? 700 : mode === "dine_out" ? 750 : mode === "emergency" ? 450 : meal.cal,
      protein_g: mode === "takeout" ? 25 : mode === "dine_out" ? 30 : mode === "emergency" ? 15 : meal.p,
      carbs_g: mode === "takeout" ? 80 : mode === "dine_out" ? 85 : mode === "emergency" ? 55 : meal.c,
      fat_g: mode === "takeout" ? 30 : mode === "dine_out" ? 32 : mode === "emergency" ? 20 : meal.f,
      fiber_g: 8,
      notes: null,
      takeout_budget: mode === "takeout" ? 35 : mode === "dine_out" ? 60 : null,
    });

    if (mode === "cook") cookIdx++;
  }

  const realityScore = isPartial ? 90 : isHard ? 55 : 82;
  const realityMessage = isPartial
    ? "Quick plan to get you through the rest of the week. Easy and low-commitment."
    : isHard
      ? "This week looks ambitious given your context. Consider swapping another night to takeout or leftovers."
      : "This plan looks achievable! Good balance of cooking and convenience.";

  return {
    reality_score: realityScore,
    reality_message: realityMessage,
    days,
    grocery_items: [
      { category: "produce", item_name: "Bell peppers", quantity: "4" },
      { category: "produce", item_name: "Broccoli", quantity: "2 heads" },
      { category: "produce", item_name: "Tomatoes", quantity: "6" },
      { category: "produce", item_name: "Onions", quantity: "3" },
      { category: "produce", item_name: "Garlic", quantity: "1 bulb" },
      { category: "produce", item_name: "Lettuce", quantity: "1 head" },
      { category: "protein", item_name: "Chicken breasts", quantity: "2 lbs" },
      ...(isPartial
        ? []
        : [
            { category: "protein", item_name: "Salmon fillets", quantity: "4 fillets" },
            { category: "protein", item_name: "Ground turkey", quantity: "1 lb" },
            { category: "protein", item_name: "Ground beef", quantity: "1 lb" },
          ]),
      { category: "dairy", item_name: "Shredded cheese", quantity: "2 cups" },
      { category: "dairy", item_name: "Sour cream", quantity: "1 container" },
      { category: "pantry", item_name: "Pasta (spaghetti)", quantity: "1 lb" },
      { category: "pantry", item_name: "Rice", quantity: "2 cups" },
      { category: "pantry", item_name: "Tortillas", quantity: "12 pack" },
      { category: "pantry", item_name: "Olive oil", quantity: "1 bottle" },
      { category: "pantry", item_name: "Soy sauce", quantity: "1 bottle" },
    ],
  };
}

async function reserveAI(client: any, operation: string): Promise<Response | (() => Promise<void>)> {
  const headers = { ...corsHeaders, "Content-Type": "application/json" };
  try {
    const { data, error } = await client.rpc("ffos_acquire_ai", { p_operation: operation });
    if (error || !data) throw new Error("Quota unavailable");
    if (data.allowed !== true) {
      if (data.reason !== "busy" && data.reason !== "daily_limit") throw new Error("Invalid quota response");
      const seconds = Math.max(1, Math.min(86400, Math.ceil(Number(data.retry_after) || 60)));
      const message =
        data.reason === "busy"
          ? "An AI request is already running. Please wait and try again."
          : "You've reached today's free AI limit. Your saved plans are still available. Limits reset at midnight UTC.";
      return new Response(JSON.stringify({ error: message }), {
        status: 429,
        headers: { ...headers, "Retry-After": String(seconds) },
      });
    }
    if (typeof data.token !== "string" || !data.token) throw new Error("Invalid quota token");
    return async () => {
      try {
        const { error } = await client.rpc("ffos_release_ai", { p_token: data.token });
        if (error) console.warn("[ai-quota] Release failed; lease will expire.");
      } catch {
        console.warn("[ai-quota] Release failed; lease will expire.");
      }
    };
  } catch {
    return new Response(JSON.stringify({ error: "AI is temporarily unavailable. Please try again shortly." }), {
      status: 503,
      headers: { ...headers, "Retry-After": "60" },
    });
  }
}

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { ensureHouseholdServingsIngredients, normalizeMacros } from "../_shared/nutrition.ts";
import { cleanGroceryQuantity, countMalformedIngredients, sanitizeGroceryRow, sanitizeIngredients } from "../_shared/ingredientSanity.ts";
import { settleNutrition } from "../_shared/nutritionSanity.ts";
import { cleanMealText, MEAL_TEXT_RULES } from "../_shared/mealText.ts";
import { makesExtraNote } from "../_shared/leftovers.ts";
import { scaleIngredientsForDinners } from "../_shared/groceryBuilder.ts";
import { ownDinnerNotice, planLeftoverFollow, protectedDayIndexes } from "../_shared/leftoverFollow.ts";
import { resolveUserLocalDate } from "../_shared/weekDates.ts";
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

    const { plan_day_id, household_id, action, selected_meal, environment, local_date, timezone } = await req.json();
    if (!plan_day_id || !household_id) throw new Error("plan_day_id and household_id required");

    // Resolve resources with the caller's permissions before any AI call or write.
    const { data: household, error: householdError } = await userClient
      .from("households")
      .select("*")
      .eq("id", household_id)
      .eq("owner_id", user.id)
      .single();

    const unavailable = () =>
      new Response(JSON.stringify({ error: "Meal not found or not accessible" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    if (householdError || !household) return unavailable();

    const { data: currentDay, error: dayError } = await userClient
      .from("plan_days")
      .select("*")
      .eq("id", plan_day_id)
      .single();
    if (dayError || !currentDay) return unavailable();

    // The requested meal must belong to the household verified above.
    const { data: currentPlan, error: planError } = await userClient
      .from("weekly_plans")
      .select("id, week_start")
      .eq("id", currentDay.plan_id)
      .eq("household_id", household.id)
      .single();
    if (planError || !currentPlan) return unavailable();

    let billingEnvironment;
    try {
      billingEnvironment = serverBillingEnvironment(environment);
    } catch (error) {
      const refused = billingEnvironmentErrorResponse(error, corsHeaders);
      if (refused) return refused;
      throw error;
    }
    if (!(await hasBillingAccess(userClient, user.id, billingEnvironment))) {
      return billingRequiredResponse(corsHeaders);
    }

    // A leftover night whose dinner is gone becomes a dinner of its own (asked for after a check-in move).
    const replacingLeftover = action === "replace_leftover";
    if (replacingLeftover) {
      const guard = await loadWeekGuard(supabaseClient, currentPlan, user.id, local_date, timezone);
      if (currentDay.meal_mode !== "leftovers" || guard.protectedDays.includes(currentDay.day_of_week)) {
        return new Response(JSON.stringify({ success: true, skipped: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }
    // The dinner the suggestions are written for: a cook night when a leftover night is being replaced.
    const suggestDay = replacingLeftover ? { ...currentDay, meal_mode: "cook" } : currentDay;

    const confirmWithoutAI =
      action === "confirm" &&
      selected_meal &&
      Array.isArray(selected_meal.ingredients) &&
      selected_meal.ingredients.length > 0;
    if (lovableApiKey && !confirmWithoutAI) {
      const allowance = await reserveAI(userClient, "swap");
      if (allowance instanceof Response) return allowance;
      releaseAI = allowance;
    }

    // ── ACTION: preview ── infer ingredients/nutrition for a custom meal WITHOUT saving
    if (action === "preview" && selected_meal) {
      if (!lovableApiKey) {
        return new Response(JSON.stringify({ error: "AI not configured" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      try {
        const built = await buildCustomRecipe(supabaseClient, household_id, selected_meal, lovableApiKey);
        if (!built) throw new Error("Could not build recipe");
        return new Response(JSON.stringify({ success: true, meal: built }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (err: any) {
        return new Response(JSON.stringify({ error: err.message || "Preview failed" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // ── ACTION: confirm ── user picked a meal, save it and sync groceries
    if (action === "confirm" && selected_meal) {
      let mealToSave = { ...selected_meal };

      // If a custom meal slipped through without ingredients (older clients), build it now.
      const hasIngredients = Array.isArray(selected_meal.ingredients) && selected_meal.ingredients.length > 0;
      if (!hasIngredients && lovableApiKey && selected_meal.meal_name) {
        const built = await buildCustomRecipe(supabaseClient, household_id, selected_meal, lovableApiKey);
        if (built) mealToSave = { ...mealToSave, ...built };
      }
      // The meal comes back from the browser: its ingredients are checked again before saving.
      if (Array.isArray(mealToSave.ingredients)) mealToSave.ingredients = sanitizeIngredients(mealToSave.ingredients);
      // Name, description and nutrition are checked again too: nothing we know is wrong gets saved.
      // (Suggested names were cleaned when they were suggested; a name the family typed is kept as typed.)
      mealToSave = { ...mealToSave, meal_description: cleanMealText({ meal_description: mealToSave.meal_description }).meal_description };
      {
        const sent = { calories: mealToSave.calories ?? null, protein_g: mealToSave.protein_g ?? null, carbs_g: mealToSave.carbs_g ?? null, fat_g: mealToSave.fat_g ?? null, fiber_g: mealToSave.fiber_g ?? null };
        // A real recipe (it has ingredients) is checked as a cooked dinner whatever the night was planned as.
        const isRecipe = Array.isArray(mealToSave.ingredients) && mealToSave.ingredients.length > 0;
        const settled = settleNutrition({ meal_mode: isRecipe || currentDay.meal_mode === "leftovers" ? "cook" : currentDay.meal_mode, meal_name: mealToSave.meal_name }, sent, sent);
        if (settled.problems.length) console.warn("[swap-meal] nutrition left empty", JSON.stringify({ meal: mealToSave.meal_name, problems: settled.problems }));
        mealToSave = { ...mealToSave, ...settled.macros };
      }

      // The week as it was, read before the swap, so leftover nights that reused this dinner can follow it.
      let weekGuard: WeekGuard | null = null;
      try {
        weekGuard = await loadWeekGuard(supabaseClient, currentPlan, user.id, local_date, timezone);
      } catch (err) {
        console.error("[swap-meal] could not read the week for leftover nights:", err);
      }

      // Leftover nights that reused the replaced dinner: decided before saving, so the new dinner is bought for them too.
      let follow: ReturnType<typeof planLeftoverFollow<any>> = { follow: [], orphaned: [] };
      if (weekGuard) {
        try {
          follow = planLeftoverFollow({
            daysBefore: weekGuard.days,
            changed: [{
              day_of_week: currentDay.day_of_week,
              meal_mode: currentDay.meal_mode,
              meal_name: mealToSave.meal_name,
              cuisine_type: mealToSave.cuisine_type || null,
              calories: mealToSave.calories ?? null,
              protein_g: mealToSave.protein_g ?? null,
              carbs_g: mealToSave.carbs_g ?? null,
              fat_g: mealToSave.fat_g ?? null,
              fiber_g: mealToSave.fiber_g ?? null,
              ingredients: mealToSave.ingredients || null,
            }],
            protectedDays: weekGuard.protectedDays,
          });
        } catch (err) {
          console.error("[swap-meal] leftover follow could not be planned:", err);
        }
      }
      const fedNights = follow.follow.map((item) => item.day.day_of_week);

      const { error: updateError } = await supabaseClient
        .from("plan_days")
        .update({
          ...(fedNights.length ? { notes: makesExtraNote(fedNights) } : {}),
          meal_name: mealToSave.meal_name,
          meal_description: mealToSave.meal_description,
          cuisine_type: mealToSave.cuisine_type || null,
          prep_time_minutes: mealToSave.prep_time_minutes || null,
          calories: mealToSave.calories ?? null,
          protein_g: mealToSave.protein_g ?? null,
          carbs_g: mealToSave.carbs_g ?? null,
          fat_g: mealToSave.fat_g ?? null,
          fiber_g: mealToSave.fiber_g || null,
          ingredients: mealToSave.ingredients || null,
          instructions: mealToSave.instructions || null,
          was_swapped: true,
        })
        .eq("id", plan_day_id);
      if (updateError) throw updateError;

      // ── Sync grocery list with de-duplication ──
      const planId = currentDay.plan_id;
      const oldIngredients = (currentDay.ingredients as any[]) || [];
      const oldKeys = oldIngredients.map((ing: any) => normalizeIngredientName(ing.name)).filter(Boolean);

      console.log(`[swap-meal] Grocery sync: planId=${planId}, old=${oldKeys.length}`);

      // Delete old meal's grocery items by normalized name match
      if (oldKeys.length > 0) {
        const { data: existing } = await supabaseClient
          .from("grocery_items")
          .select("id, item_name")
          .eq("plan_id", planId);
        const toDelete = (existing || [])
          .filter((row: any) => oldKeys.includes(normalizeIngredientName(row.item_name)))
          .map((row: any) => row.id);
        if (toDelete.length > 0) {
          const { error: delErr } = await supabaseClient.from("grocery_items").delete().in("id", toDelete);
          if (delErr) console.error(`[swap-meal] Failed to delete old groceries:`, delErr.message);
          else console.log(`[swap-meal] Deleted ${toDelete.length} old grocery items`);
        }
      }

      // Insert new ingredients with de-duplication against remaining items
      // A dinner that now feeds leftover nights is bought for those nights as well.
      await addMealGroceries(
        supabaseClient,
        planId,
        scaleIngredientsForDinners((mealToSave.ingredients as any[]) || [], 1 + fedNights.length),
      );

      // Leftover nights that reused the replaced dinner now reuse the new one. Past and logged nights never change.
      const leftoverUpdates: any[] = [];
      const notices: string[] = [];
      if (weekGuard) {
        try {
          for (const item of follow.follow) {
            const { error: followErr } = await supabaseClient.from("plan_days").update(item.patch).eq("id", item.day.id);
            if (followErr) {
              console.error("[swap-meal] leftover night not updated:", followErr.message);
              continue;
            }
            leftoverUpdates.push({ id: item.day.id, day_of_week: item.day.day_of_week, ...item.patch });
            notices.push(item.notice);
          }
          if (follow.follow.length || follow.orphaned.length) {
            console.log(`[swap-meal] leftovers: ${leftoverUpdates.length} followed, ${follow.orphaned.length} left without a source`);
          }
        } catch (err) {
          console.error("[swap-meal] leftover follow failed:", err);
        }
      }

      return new Response(JSON.stringify({ success: true, meal: mealToSave, leftover_updates: leftoverUpdates, notices }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── ACTION: suggest (default) ── generate 3 options
    const { data: allDays } = await supabaseClient
      .from("plan_days")
      .select("meal_name, meal_mode")
      .eq("plan_id", currentDay.plan_id);

    const otherMeals =
      allDays?.filter((d: any) => d.meal_name && d.meal_name !== currentDay.meal_name).map((d: any) => d.meal_name) ||
      [];

    const { data: preferences } = await supabaseClient
      .from("household_preferences")
      .select("*")
      .eq("household_id", household_id)
      .single();

    // Recency-weighted feedback for balanced learning (28-day exclusion window)
    const twentyEightDaysAgo = new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString();
    const { data: feedback } = await supabaseClient
      .from("meal_feedback")
      .select("meal_name, feedback, created_at")
      .eq("household_id", household_id)
      .gte("created_at", twentyEightDaysAgo)
      .order("created_at", { ascending: false })
      .limit(80);

    const dislikeCounts: Record<string, number> = {};
    for (const f of feedback || []) {
      if (["kids_refused", "too_hard"].includes((f as any).feedback)) {
        dislikeCounts[f.meal_name] = (dislikeCounts[f.meal_name] || 0) + 1;
      }
    }
    const hardExcludeMeals = Object.entries(dislikeCounts)
      .filter(([_, c]) => c >= 2)
      .map(([n]) => n);
    const dislikedMeals = Object.keys(dislikeCounts);

    const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

    let suggestions: any[] = [];

    if (lovableApiKey) {
      const householdServings = Math.max(1, (Number(household.num_adults) || 0) + (Number(household.num_children) || 0));
      const prompt = [
        `Suggest THREE alternative ${suggestDay.meal_mode} meals for ${dayNames[currentDay.day_of_week]} for a family of ${household.num_adults} adults and ${household.num_children} children.`,
        `Current meal to replace: "${currentDay.meal_name}".`,
        `Other meals already planned this week (avoid duplicates): ${otherMeals.join(", ")}.`,
        preferences?.cuisines_liked?.length ? `Preferred cuisines: ${preferences.cuisines_liked.join(", ")}.` : "",
        preferences?.allergies?.length ? `ALLERGIES (must avoid): ${preferences.allergies.join(", ")}.` : "",
        preferences?.dietary_preferences?.length ? `Dietary: ${preferences.dietary_preferences.join(", ")}.` : "",
        preferences?.foods_to_avoid?.length
          ? `FOODS TO AVOID (the family does not eat these — never include them in any meal): ${preferences.foods_to_avoid.join(", ")}.`
          : "",
        hardExcludeMeals.length
          ? `🚫 HARD EXCLUDE — Family disliked these 2+ times in the last 28 days. DO NOT suggest these or close variations: ${hardExcludeMeals.join(", ")}.`
          : "",
        dislikedMeals.filter((m) => !hardExcludeMeals.includes(m)).length
          ? `Soft-avoid (recently disliked once): ${dislikedMeals.filter((m) => !hardExcludeMeals.includes(m)).join(", ")}.`
          : "",
        `Meal mode: ${suggestDay.meal_mode}.`,
        replacingLeftover
          ? `This night was planned as leftovers of a dinner that is no longer being cooked. Suggest quick, simple dinners (30 minutes or less).`
          : "",
        preferences?.cooking_time_tolerance
          ? `Cooking time tolerance: ${preferences.cooking_time_tolerance}. Match the replacement meal's prep time to this preference.`
          : "",
        `NUTRITION (PER SINGLE SERVING): SUM each ingredient's contribution — do not guess round numbers. Reference (cooked, per 100g): chicken breast 31g protein/165cal; chicken thigh 26g/209cal; ground beef 26g/250cal; salmon 22g/208cal; tofu 17g/144cal; canned chickpeas/beans drained 7g protein+7g fiber/120cal/20g carbs; cooked rice 2.7g/130cal/28g carbs; cooked pasta 6g/158cal/31g carbs; cheese 25g/400cal; olive oil 1 tbsp 14g fat/120cal. Conversions: 1 oz ≈ 28g (so 5 oz chicken ≈ 43g protein; 7.5 oz canned chickpeas ≈ 15g protein). Sanity check: any meal with ≥4 oz meat AND a legume/grain side must show 35g+ protein. Always include fiber_g.`,
        `IMPORTANT — Ingredient quantities MUST be for the FULL HOUSEHOLD (${householdServings} servings total — ${household.num_adults} adults and ${household.num_children} children). Use sensible family-sized units (e.g. "1.5" lb chicken breast, "2" cups rice, "2" tbsp olive oil). Keep units in the "unit" field, numeric amounts in "quantity".`,
        `Provide detailed step-by-step cooking instructions with 6-10 steps.`,
        MEAL_TEXT_RULES,
        `IMPORTANT: Make the three suggestions varied — different cuisines or styles so the user has a real choice.`,
      ]
        .filter(Boolean)
        .join("\n");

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
            {
              role: "system",
              content: "You are a family meal planning assistant. Return ONLY valid JSON, no markdown.",
            },
            { role: "user", content: prompt },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "suggest_meals",
                description: "Suggest three replacement meals with recipes",
                parameters: {
                  type: "object",
                  properties: {
                    meals: {
                      type: "array",
                      description: "Array of exactly 3 meal suggestions",
                      items: {
                        type: "object",
                        properties: {
                          meal_name: { type: "string" },
                          meal_description: { type: "string" },
                          cuisine_type: { type: "string" },
                          prep_time_minutes: { type: "number" },
                          calories: { type: "number" },
                          protein_g: { type: "number" },
                          carbs_g: { type: "number" },
                          fat_g: { type: "number" },
                          fiber_g: { type: "number" },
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
                  },
                  required: ["meals"],
                },
              },
            },
          ],
          tool_choice: { type: "function", function: { name: "suggest_meals" } },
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
        throw new Error(`AI gateway error: ${status}`);
      }

      const aiResult = await aiResponse.json();
      const toolCall = aiResult.choices?.[0]?.message?.tool_calls?.[0];
      if (!toolCall) throw new Error("No tool call returned from AI");

      const parsed = JSON.parse(toolCall.function.arguments);
      suggestions = parsed.meals || [parsed];
      // Suggestions with broken ingredients are left out; the rest are shown.
      const wellFormed = suggestions.filter((meal: any) => countMalformedIngredients([meal]) === 0);
      if (wellFormed.length < suggestions.length) {
        console.warn(`[swap-meal] ${suggestions.length - wellFormed.length} suggestion(s) had malformed ingredients`);
        if (wellFormed.length > 0) suggestions = wellFormed;
      }
      suggestions = suggestions.map((meal: any) =>
        Array.isArray(meal.ingredients) ? { ...meal, ingredients: sanitizeIngredients(meal.ingredients) } : meal
      );
    } else {
      // Fallback mock
      suggestions = [
        {
          meal_name: "Honey Garlic Chicken",
          meal_description: "Sweet and savory chicken thighs with steamed rice",
          cuisine_type: "Asian",
          prep_time_minutes: 25,
          calories: 550,
          protein_g: 35,
          carbs_g: 50,
          fat_g: 20,
          fiber_g: 4,
          ingredients: [
            { name: "chicken thighs", quantity: "2", unit: "pieces" },
            { name: "honey", quantity: "2", unit: "tbsp" },
            { name: "garlic", quantity: "3", unit: "cloves" },
            { name: "soy sauce", quantity: "2", unit: "tbsp" },
            { name: "rice", quantity: "1", unit: "cup" },
          ],
          instructions: [
            "Season chicken thighs with salt and pepper.",
            "Mix honey, minced garlic, and soy sauce.",
            "Pan-sear chicken 5 min per side.",
            "Pour sauce over and simmer 10 min.",
            "Serve over steamed rice.",
          ],
        },
        {
          meal_name: "Black Bean Tacos",
          meal_description: "Vegetarian tacos with fresh salsa and avocado",
          cuisine_type: "Mexican",
          prep_time_minutes: 15,
          calories: 480,
          protein_g: 18,
          carbs_g: 58,
          fat_g: 16,
          fiber_g: 12,
          ingredients: [
            { name: "black beans", quantity: "1", unit: "can" },
            { name: "corn tortillas", quantity: "4", unit: "pieces" },
            { name: "avocado", quantity: "1", unit: "whole" },
            { name: "salsa", quantity: "0.5", unit: "cup" },
            { name: "lime", quantity: "1", unit: "whole" },
          ],
          instructions: [
            "Heat black beans with cumin and chili powder.",
            "Warm tortillas.",
            "Dice avocado.",
            "Assemble tacos with beans, avocado, and salsa.",
            "Squeeze lime on top.",
          ],
        },
        {
          meal_name: "Lemon Herb Salmon",
          meal_description: "Baked salmon with roasted vegetables",
          cuisine_type: "Mediterranean",
          prep_time_minutes: 30,
          calories: 520,
          protein_g: 40,
          carbs_g: 25,
          fat_g: 28,
          fiber_g: 6,
          ingredients: [
            { name: "salmon fillet", quantity: "1", unit: "piece" },
            { name: "lemon", quantity: "1", unit: "whole" },
            { name: "broccoli", quantity: "1", unit: "cup" },
            { name: "olive oil", quantity: "1", unit: "tbsp" },
            { name: "herbs de provence", quantity: "1", unit: "tsp" },
          ],
          instructions: [
            "Preheat oven to 400°F.",
            "Season salmon with lemon, olive oil, and herbs.",
            "Toss broccoli with olive oil and salt.",
            "Bake salmon and broccoli together 20 min.",
            "Serve with lemon wedges.",
          ],
        },
      ];
    }

    // Ensure household-servings ingredients and normalize per-serving macros before returning
    const hhServings = Math.max(1, (Number(household.num_adults) || 0) + (Number(household.num_children) || 0));
    suggestions = (suggestions || []).map((s: any) => {
      const scaledIngs = Array.isArray(s.ingredients) && s.ingredients.length > 0
        ? ensureHouseholdServingsIngredients(s.ingredients, hhServings)
        : s.ingredients;
      const m = normalizeMacros(
        { calories: s.calories, protein_g: s.protein_g, carbs_g: s.carbs_g, fat_g: s.fat_g, fiber_g: s.fiber_g },
        scaledIngs,
        hhServings,
      );
      const mode = replacingLeftover || currentDay.meal_mode === "leftovers" ? "cook" : currentDay.meal_mode;
      const cleaned = cleanMealText({ ...s, meal_mode: mode });
      const original = { calories: s.calories ?? null, protein_g: s.protein_g ?? null, carbs_g: s.carbs_g ?? null, fat_g: s.fat_g ?? null, fiber_g: s.fiber_g ?? null };
      const settled = settleNutrition({ meal_mode: mode, meal_name: cleaned.meal_name }, {
        calories: m.calories || s.calories,
        protein_g: m.protein_g || s.protein_g,
        carbs_g: m.carbs_g || s.carbs_g,
        fat_g: m.fat_g || s.fat_g,
        fiber_g: m.fiber_g || s.fiber_g,
      }, original);
      if (settled.problems.length) console.warn("[swap-meal] nutrition left empty", JSON.stringify({ meal: cleaned.meal_name, problems: settled.problems, original }));
      const { meal_mode: _mode, ...rest } = cleaned;
      return { ...rest, ingredients: scaledIngs, ...settled.macros };
    });

    // A leftover night with nothing left to reuse: save the first quick dinner and buy for it.
    if (replacingLeftover) {
      const pick = suggestions.find((m: any) => m?.meal_name && Array.isArray(m.ingredients) && m.ingredients.length > 0);
      if (!pick) throw new Error("No dinner could be planned for that night");
      const { error: ownErr } = await supabaseClient
        .from("plan_days")
        .update({
          meal_mode: "cook",
          meal_name: pick.meal_name,
          meal_description: pick.meal_description,
          cuisine_type: pick.cuisine_type || null,
          prep_time_minutes: pick.prep_time_minutes || null,
          calories: pick.calories,
          protein_g: pick.protein_g,
          carbs_g: pick.carbs_g,
          fat_g: pick.fat_g,
          fiber_g: pick.fiber_g || null,
          ingredients: pick.ingredients || null,
          instructions: pick.instructions || null,
          leftover_source_day: null,
          notes: null,
          was_swapped: true,
        })
        .eq("id", plan_day_id);
      if (ownErr) throw ownErr;
      await addMealGroceries(supabaseClient, currentDay.plan_id, pick.ingredients || []);
      return new Response(
        JSON.stringify({
          success: true,
          meal: { ...pick, meal_mode: "cook" },
          notice: ownDinnerNotice(currentDay.day_of_week, pick.meal_name),
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Return suggestions without saving — user picks one
    return new Response(JSON.stringify({ success: true, suggestions }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("swap-meal error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } finally {
    await releaseAI?.();
  }
});

interface WeekGuard {
  days: any[];
  protectedDays: number[];
}

/** The plan's days plus the ones a change must never touch: past days and logged dinners. */
async function loadWeekGuard(
  client: any,
  plan: { id: string; week_start: string },
  userId: string,
  localDate?: string | null,
  timezone?: string | null,
): Promise<WeekGuard> {
  const { data: days, error } = await client.from("plan_days").select("*").eq("plan_id", plan.id);
  if (error) throw error;
  const ids = (days || []).map((d: any) => d.id);
  const [checkins, ratings, device] = await Promise.all([
    client.from("evening_checkins").select("plan_day_id").in("plan_day_id", ids),
    client.from("meal_feedback").select("plan_day_id").in("plan_day_id", ids),
    client.from("push_subscriptions").select("timezone").eq("user_id", userId).order("updated_at", { ascending: false }).limit(1),
  ]);
  if (checkins.error) throw checkins.error;
  if (ratings.error) throw ratings.error;
  const loggedIds = new Set([...(checkins.data || []), ...(ratings.data || [])].map((r: any) => r.plan_day_id));
  const loggedDays = (days || []).filter((d: any) => loggedIds.has(d.id)).map((d: any) => d.day_of_week);
  const savedZone = device.data?.[0]?.timezone;
  const zone = timezone || (savedZone && savedZone !== "UTC" ? savedZone : "America/Chicago");
  const today = resolveUserLocalDate(localDate, zone);
  const todayIdx = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${plan.week_start}T00:00:00Z`)) / 86_400_000);
  return { days: days || [], protectedDays: protectedDayIndexes(Number.isFinite(todayIdx) ? todayIdx : 7, loggedDays) };
}

/** Adds a dinner's ingredients to the plan's grocery list, merging into rows that are already there. */
async function addMealGroceries(client: any, planId: string, newIngredients: any[]): Promise<void> {
  console.log(`[swap-meal] Processing ${newIngredients.length} new ingredients with dedup`);
  if (newIngredients.length > 0) {
    // Re-fetch what's left so we can merge into existing rows
    const { data: remaining } = await client
      .from("grocery_items")
      .select("id, item_name, quantity")
      .eq("plan_id", planId);

    const remainingByKey = new Map<string, { id: string; item_name: string; quantity: string | null }>();
    for (const row of remaining || []) {
      const key = normalizeIngredientName(row.item_name);
      if (key && !remainingByKey.has(key)) remainingByKey.set(key, row);
    }

    // Group incoming ingredients by normalized name first
    const incomingByKey = new Map<string, { name: string; parts: string[] }>();
    for (const ing of newIngredients) {
      const key = normalizeIngredientName(ing.name);
      if (!key) continue;
      const part = ing.quantity ? `${ing.quantity}${ing.unit ? " " + ing.unit : ""}`.trim() : "";
      const entry = incomingByKey.get(key);
      if (entry) {
        if (part) entry.parts.push(part);
      } else {
        incomingByKey.set(key, { name: ing.name, parts: part ? [part] : [] });
      }
    }

    const toInsert: any[] = [];
    for (const [key, group] of incomingByKey) {
      const newQty = combineQuantities(group.parts);
      const existing = remainingByKey.get(key);
      if (existing) {
        // Merge into existing row
        const mergedQty = combineQuantities([existing.quantity || "", newQty].filter(Boolean));
        await client
          .from("grocery_items")
          .update({ quantity: cleanGroceryQuantity(mergedQty || existing.quantity) || null, source: "swap" })
          .eq("id", existing.id);
      } else {
        const row = sanitizeGroceryRow({
          plan_id: planId,
          item_name: group.name,
          quantity: newQty || null,
          category: categorizeIngredient(group.name),
          is_checked: false,
          is_staple: false,
          source: "swap",
        });
        if (row) toInsert.push(row);
      }
    }

    if (toInsert.length > 0) {
      const { error: insertErr } = await client.from("grocery_items").insert(toInsert);
      if (insertErr) console.error(`[swap-meal] Failed to insert groceries:`, insertErr.message);
      else
        console.log(
          `[swap-meal] Inserted ${toInsert.length} new + merged ${incomingByKey.size - toInsert.length} existing`,
        );
    } else {
      console.log(`[swap-meal] All ${incomingByKey.size} ingredients merged into existing grocery rows`);
    }
  }
}

function categorizeIngredient(name: string): string {
  const n = name.toLowerCase();
  const produce = [
    "lettuce",
    "tomato",
    "onion",
    "garlic",
    "pepper",
    "carrot",
    "broccoli",
    "spinach",
    "potato",
    "avocado",
    "lime",
    "lemon",
    "cilantro",
    "cucumber",
    "zucchini",
    "mushroom",
    "celery",
    "ginger",
    "basil",
    "parsley",
    "corn",
    "cabbage",
    "kale",
    "bell pepper",
  ];
  const protein = [
    "chicken",
    "beef",
    "pork",
    "salmon",
    "shrimp",
    "tofu",
    "turkey",
    "fish",
    "sausage",
    "bacon",
    "lamb",
    "tuna",
    "egg",
  ];
  const dairy = ["cheese", "milk", "butter", "yogurt", "cream", "sour cream", "mozzarella", "parmesan"];
  const frozen = ["frozen", "ice cream"];
  if (produce.some((p) => n.includes(p))) return "produce";
  if (protein.some((p) => n.includes(p))) return "protein";
  if (dairy.some((p) => n.includes(p))) return "dairy";
  if (frozen.some((p) => n.includes(p))) return "frozen";
  return "pantry";
}

// ---- Ingredient alias map: maps colloquial / regional names to a canonical key.
// Keep keys lowercase, singular, descriptor-stripped — they're matched AFTER basic normalization.
const INGREDIENT_ALIASES: Record<string, string> = {
  // Peppers
  capsicum: "bell pepper",
  "red capsicum": "bell pepper",
  "green capsicum": "bell pepper",
  "yellow capsicum": "bell pepper",
  "sweet pepper": "bell pepper",
  "red bell pepper": "bell pepper",
  "green bell pepper": "bell pepper",
  "yellow bell pepper": "bell pepper",
  "orange bell pepper": "bell pepper",
  // Greens
  rocket: "arugula",
  coriander: "cilantro",
  "coriander leaf": "cilantro",
  "fresh coriander": "cilantro",
  "spring onion": "scallion",
  "green onion": "scallion",
  // Squash
  courgette: "zucchini",
  aubergine: "eggplant",
  brinjal: "eggplant",
  // Roots
  swede: "rutabaga",
  // Tomato
  tomatoe: "tomato",
  "roma tomato": "tomato",
  "cherry tomato": "tomato",
  "plum tomato": "tomato",
  // Beans / legumes
  garbanzo: "chickpea",
  "garbanzo bean": "chickpea",
  "chick pea": "chickpea",
  // Onion family
  "yellow onion": "onion",
  "white onion": "onion",
  "brown onion": "onion",
  "red onion": "onion",
  shallot: "shallot",
  // Cheeses
  parmigiano: "parmesan",
  "parmigiano reggiano": "parmesan",
  "mozzarella cheese": "mozzarella",
  "cheddar cheese": "cheddar",
  // Pasta / grain
  "spaghetti pasta": "spaghetti",
  "penne pasta": "penne",
  // Oils
  evoo: "olive oil",
  "extra virgin olive oil": "olive oil",
  // Sauces
  "soya sauce": "soy sauce",
  "tomato passata": "tomato sauce",
  passata: "tomato sauce",
  // Meat
  mince: "ground beef",
  "minced beef": "ground beef",
  "beef mince": "ground beef",
  "minced pork": "ground pork",
  "minced chicken": "ground chicken",
  "minced turkey": "ground turkey",
  prawn: "shrimp",
  prawns: "shrimp",
  // Dairy
  "double cream": "heavy cream",
  "whipping cream": "heavy cream",
  // Misc
  "stock cube": "bouillon",
  "ice berg lettuce": "lettuce",
  "iceberg lettuce": "lettuce",
  "romaine lettuce": "lettuce",
};

// Normalize ingredient name for grouping/dedup (e.g. "Yellow Onions" -> "onion", "Capsicum" -> "bell pepper")
function normalizeIngredientName(name: string | null | undefined): string {
  if (!name) return "";
  let n = name.toLowerCase().trim();
  // Strip parenthetical notes
  n = n.replace(/\([^)]*\)/g, "").trim();
  // Strip trailing comma-clauses ("onion, finely diced")
  n = n.split(",")[0].trim();
  // Strip leading descriptors (repeat to catch stacked descriptors)
  const descriptor =
    /^(fresh|dried|chopped|minced|diced|sliced|grated|shredded|whole|raw|cooked|ground|large|small|medium|extra|organic|ripe|frozen|baby|young|crushed|peeled|boneless|skinless|lean|free[- ]range)\s+/;
  while (descriptor.test(n)) n = n.replace(descriptor, "");
  // Drop trailing simple plural
  if (n.endsWith("ies")) n = n.slice(0, -3) + "y";
  else if (n.endsWith("es") && !n.endsWith("ses")) n = n.slice(0, -2);
  else if (n.endsWith("s") && !n.endsWith("ss")) n = n.slice(0, -1);
  n = n.replace(/\s+/g, " ").trim();
  // Apply alias map (try full key, then last 2 words, then last word)
  if (INGREDIENT_ALIASES[n]) return INGREDIENT_ALIASES[n];
  const parts = n.split(" ");
  if (parts.length > 2) {
    const tail2 = parts.slice(-2).join(" ");
    if (INGREDIENT_ALIASES[tail2]) return INGREDIENT_ALIASES[tail2];
  }
  if (parts.length > 1) {
    const tail1 = parts[parts.length - 1];
    if (INGREDIENT_ALIASES[tail1]) return INGREDIENT_ALIASES[tail1];
  }
  return n;
}

// ---- Unit conversion tables (to a canonical base per dimension)
// Volume canonical: tbsp (1 cup = 16 tbsp, 1 tsp = 1/3 tbsp)
const VOLUME_TO_TBSP: Record<string, number> = {
  tbsp: 1,
  tablespoon: 1,
  tablespoons: 1,
  tbs: 1,
  tbl: 1,
  tsp: 1 / 3,
  teaspoon: 1 / 3,
  teaspoons: 1 / 3,
  cup: 16,
  cups: 16,
  c: 16,
  "fl oz": 2,
  "fluid ounce": 2,
  "fluid ounces": 2,
  floz: 2,
  pint: 32,
  pints: 32,
  pt: 32,
  quart: 64,
  quarts: 64,
  qt: 64,
  gallon: 256,
  gallons: 256,
  gal: 256,
  ml: 0.0676,
  milliliter: 0.0676,
  milliliters: 0.0676,
  millilitre: 0.0676,
  l: 67.628,
  liter: 67.628,
  liters: 67.628,
  litre: 67.628,
  litres: 67.628,
};
// Weight canonical: gram
const WEIGHT_TO_G: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  gm: 1,
  kg: 1000,
  kilo: 1000,
  kilogram: 1000,
  kilograms: 1000,
  oz: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
};
// Count-style — kept as-is per unit
const COUNT_UNITS = new Set([
  "",
  "piece",
  "pieces",
  "pc",
  "clove",
  "cloves",
  "slice",
  "slices",
  "can",
  "cans",
  "jar",
  "jars",
  "bunch",
  "bunches",
  "head",
  "heads",
  "stalk",
  "stalks",
  "sprig",
  "sprigs",
  "pinch",
  "pinches",
  "dash",
  "dashes",
  "package",
  "packages",
  "pkg",
  "packet",
  "packets",
  "stick",
  "sticks",
  "leaf",
  "leaves",
  "ear",
  "ears",
  "fillet",
  "fillets",
  "breast",
  "breasts",
]);

function classifyUnit(unit: string): { dim: "volume" | "weight" | "count"; key: string; factor: number } {
  const u = unit.trim().toLowerCase().replace(/\.$/, "");
  if (u in VOLUME_TO_TBSP) return { dim: "volume", key: "tbsp", factor: VOLUME_TO_TBSP[u] };
  if (u in WEIGHT_TO_G) return { dim: "weight", key: "g", factor: WEIGHT_TO_G[u] };
  // Singularize trailing s for count units
  const singular = u.endsWith("s") && !u.endsWith("ss") ? u.slice(0, -1) : u;
  return { dim: "count", key: singular, factor: 1 };
}

function formatVolume(tbsp: number): string {
  if (tbsp >= 16) return `${round(tbsp / 16)} cup`;
  if (tbsp >= 1) return `${round(tbsp)} tbsp`;
  return `${round(tbsp * 3)} tsp`;
}
function formatWeight(g: number): string {
  if (g >= 1000) return `${round(g / 1000)} kg`;
  if (g >= 100) return `${Math.round(g)} g`;
  return `${round(g)} g`;
}
function round(n: number): number {
  return Math.round(n * 100) / 100;
}

// Combine quantity strings. Converts compatible units (volume / weight) to a single canonical form.
// Same-key counts sum; incompatible bits are concatenated with " + ".
function combineQuantities(parts: string[]): string {
  const cleaned = parts.map((p) => p.trim()).filter(Boolean);
  if (cleaned.length === 0) return "";
  if (cleaned.length === 1) return cleaned[0];

  let volumeTbsp = 0;
  let weightG = 0;
  const counts = new Map<string, number>();
  const unparsed: string[] = [];

  for (const p of cleaned) {
    const m = p.match(/^([\d.]+(?:\s*\/\s*[\d.]+)?)\s*(.*)$/);
    if (!m) {
      unparsed.push(p);
      continue;
    }
    let amount = 0;
    const numStr = m[1].replace(/\s/g, "");
    if (numStr.includes("/")) {
      const [a, b] = numStr.split("/").map(Number);
      if (b) amount = a / b;
    } else {
      amount = parseFloat(numStr);
    }
    if (isNaN(amount)) {
      unparsed.push(p);
      continue;
    }
    const { dim, key, factor } = classifyUnit(m[2] || "");
    if (dim === "volume") volumeTbsp += amount * factor;
    else if (dim === "weight") weightG += amount * factor;
    else counts.set(key, (counts.get(key) || 0) + amount);
  }

  const out: string[] = [];
  if (volumeTbsp > 0) out.push(formatVolume(volumeTbsp));
  if (weightG > 0) out.push(formatWeight(weightG));
  for (const [unit, amount] of counts) {
    const rounded = round(amount);
    out.push(unit ? `${rounded} ${unit}` : `${rounded}`);
  }
  return [...out, ...unparsed].join(" + ");
}

// Build a complete recipe from name + description using AI (allergy/diet aware).
async function buildCustomRecipe(
  client: any,
  household_id: string,
  selected_meal: any,
  lovableApiKey: string,
  attempt = 1,
): Promise<any | null> {
  const [hhRes, prefsRes] = await Promise.all([
    client
      .from("households")
      .select("num_adults, num_children, child_age_bands")
      .eq("id", household_id)
      .single(),
    client
      .from("household_preferences")
      .select("allergies, dietary_preferences, foods_to_avoid")
      .eq("household_id", household_id)
      .maybeSingle(),
  ]);
  const hh = hhRes.data;
  const prefs = prefsRes.data;
  const customServings = Math.max(1, (Number(hh?.num_adults) || 2) + (Number(hh?.num_children) || 0));

  const prompt = [
    `Create a family-friendly dinner recipe for "${selected_meal.meal_name}".`,
    selected_meal.meal_description ? `Notes: "${selected_meal.meal_description}".` : "",
    `Household: ${hh?.num_adults ?? 2} adults, ${hh?.num_children ?? 0} children (${customServings} servings total).`,
    hh?.child_age_bands?.length ? `Children ages: ${hh.child_age_bands.join(", ")}.` : "",
    prefs?.allergies?.length ? `ALLERGIES (must avoid): ${prefs.allergies.join(", ")}.` : "",
    prefs?.dietary_preferences?.length ? `Dietary: ${prefs.dietary_preferences.join(", ")}.` : "",
    prefs?.foods_to_avoid?.length ? `FOODS TO AVOID: ${prefs.foods_to_avoid.join(", ")}.` : "",
    `Ingredients: distinct common grocery names, quantities for the FULL HOUSEHOLD (${customServings} servings total), numeric "quantity" and unit in "unit".`,
    `Nutrition: PER SINGLE SERVING (calories, protein_g, carbs_g, fat_g, fiber_g).`,
    `Instructions: 6-8 clear, concise cooking steps.`,
    MEAL_TEXT_RULES,
  ]
    .filter(Boolean)
    .join("\n");

  const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    signal: AbortSignal.timeout(25_000),
    method: "POST",
    headers: { Authorization: `Bearer ${lovableApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3.1-flash-lite",
      messages: [
        {
          role: "system",
          content:
            "You are a recipe expert. Return ONLY valid JSON via the provided tool. Use real, specific grocery ingredient names with no duplicates.",
        },
        { role: "user", content: prompt },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "build_recipe",
            description: "Build a complete recipe from a meal name and optional description",
            parameters: {
              type: "object",
              properties: {
                cuisine_type: { type: "string" },
                prep_time_minutes: { type: "number" },
                calories: { type: "number" },
                protein_g: { type: "number" },
                carbs_g: { type: "number" },
                fat_g: { type: "number" },
                fiber_g: { type: "number" },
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
                instructions: { type: "array", items: { type: "string" } },
              },
              required: ["calories", "protein_g", "carbs_g", "fat_g", "ingredients", "instructions"],
            },
          },
        },
      ],
      tool_choice: { type: "function", function: { name: "build_recipe" } },
    }),
  });

  if (!aiRes.ok) {
    console.error(`[swap-meal] buildCustomRecipe AI failed: ${aiRes.status}`);
    return null;
  }
  const out = await aiRes.json();
  const tc = out.choices?.[0]?.message?.tool_calls?.[0];
  if (!tc) return null;
  const built = JSON.parse(tc.function.arguments);
  // Broken ingredients: ask once more, then keep only what can be cleaned safely.
  if (countMalformedIngredients([built]) > 0) {
    console.warn(`[swap-meal] custom recipe had malformed ingredients (attempt ${attempt})`);
    if (attempt < 2) return buildCustomRecipe(client, household_id, selected_meal, lovableApiKey, attempt + 1);
  }
  built.ingredients = sanitizeIngredients(built.ingredients);

  // Dedup ingredients in the AI response itself
  const seen = new Map<string, any>();
  for (const ing of built.ingredients || []) {
    const key = normalizeIngredientName(ing.name);
    if (!key) continue;
    const existing = seen.get(key);
    if (existing) {
      const part = ing.quantity ? `${ing.quantity}${ing.unit ? " " + ing.unit : ""}`.trim() : "";
      const existingPart = existing.quantity
        ? `${existing.quantity}${existing.unit ? " " + existing.unit : ""}`.trim()
        : "";
      const merged = combineQuantities([existingPart, part].filter(Boolean));
      existing.quantity = merged;
      existing.unit = "";
    } else {
      seen.set(key, { ...ing });
    }
  }
  built.ingredients = ensureHouseholdServingsIngredients(Array.from(seen.values()), customServings);

  const macros = normalizeMacros(
    {
      calories: built.calories,
      protein_g: built.protein_g,
      carbs_g: built.carbs_g,
      fat_g: built.fat_g,
      fiber_g: built.fiber_g,
    },
    built.ingredients,
    customServings,
  );

  const settled = settleNutrition({ meal_mode: "cook", meal_name: selected_meal.meal_name }, {
    calories: macros.calories || built.calories,
    protein_g: macros.protein_g || built.protein_g,
    carbs_g: macros.carbs_g || built.carbs_g,
    fat_g: macros.fat_g || built.fat_g,
    fiber_g: macros.fiber_g || built.fiber_g,
  }, { calories: built.calories, protein_g: built.protein_g, carbs_g: built.carbs_g, fat_g: built.fat_g, fiber_g: built.fiber_g });
  if (settled.problems.length) console.warn("[swap-meal] nutrition left empty", JSON.stringify({ meal: selected_meal.meal_name, problems: settled.problems }));
  // The family typed this name, so only the description is tidied.
  return {
    meal_name: selected_meal.meal_name,
    meal_description: cleanMealText({ meal_mode: "cook", meal_description: selected_meal.meal_description }).meal_description,
    cuisine_type: selected_meal.cuisine_type || built.cuisine_type,
    prep_time_minutes: selected_meal.prep_time_minutes || built.prep_time_minutes,
    ...settled.macros,
    ingredients: built.ingredients,
    instructions: built.instructions,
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

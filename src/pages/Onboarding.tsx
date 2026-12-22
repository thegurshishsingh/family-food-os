import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowRight, ArrowLeft, Check, Plus, X, CalendarDays } from "lucide-react";
import Logo from "@/components/Logo";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { parseBudgetInput } from "@/lib/budget";
import { CHILD_AGE_BANDS, syncChildAgeBandSlots } from "@/lib/childAgeBands";
import { trackEvent } from "@/lib/analytics";
import { buildFastFirstPlanSetup, buildWeekendFollowUpPlanSetup } from "@/lib/fastFirstPlan";
import { getLocalDateString } from "@/lib/weekDates";
import { createHouseholdIfMissing, findHousehold } from "@/lib/householdLoad";
import { getStripeEnvironment } from "@/lib/stripe";
import { trackOnce } from "@/lib/metaPixel";

const CUISINES = ["Italian", "Mexican", "Chinese", "Japanese", "Indian", "Thai", "Mediterranean", "American", "Korean", "French", "Middle Eastern", "Vietnamese"];
const DIETARY = ["Vegetarian", "Vegan", "Gluten-free", "Dairy-free", "Keto", "Paleo", "Halal", "Kosher", "Low-sodium", "Nut-free"];
const ALLERGIES = ["Peanuts", "Tree nuts", "Milk", "Eggs", "Fish", "Shellfish", "Wheat", "Soy", "Sesame"];
const FOODS_TO_AVOID = ["Beef", "Pork", "Lamb", "Fish", "Shellfish", "Organ meats", "Tofu", "Mushrooms", "Spicy food", "Raw food"];
const HEALTH_GOALS = ["Balanced family eating", "Lose weight", "Gain weight", "Higher protein", "Maintain"];
const COOKING_TOLERANCES = [
  { value: "minimal", label: "Minimal (15 min max)" },
  { value: "low", label: "Low (30 min max)" },
  { value: "medium", label: "Medium (45 min)" },
  { value: "high", label: "High (60+ min, I love cooking)" },
];

const STEPS = [
  { title: "Your household", desc: "So the plan fits the people actually eating it — not a generic recipe feed." },
  { title: "Food preferences", desc: "We learn what gets eaten and what gets thrown out, so less food (and money) hits the trash." },
  { title: "Logistics", desc: "Budget, time, and grocery rhythm — so the week is realistic, not aspirational." },
  { title: "Your meals", desc: "Lock in the dinners your family already loves. Fewer 5pm decisions, more wins on repeat." },
];

const Onboarding = () => {
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [generatingFirstPlan, setGeneratingFirstPlan] = useState(false);
  const [progressStage, setProgressStage] = useState("Reading your household preferences");
  const navigate = useNavigate();
  const { toast } = useToast();

  // Redirect if household already exists
  useEffect(() => {
    const checkExisting = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      try {
        const hh = await findHousehold(user.id);
        if (hh) {
          navigate("/planner", { replace: true });
          return;
        }
        const provider = user.app_metadata.provider;
        const accountAge = Date.now() - Date.parse(user.created_at ?? "");
        if (provider && provider !== "email" && accountAge <= 15 * 60 * 1000) {
          trackOnce(`registration_${user.id}`, "CompleteRegistration");
        }
      } catch (err) {
        toast({ variant: "destructive", title: "Couldn't load your household", description: err instanceof Error ? err.message : "Please try again." });
      }
    };
    checkExisting();
  }, [navigate]);

  // Step 1 - Household
  const [householdName, setHouseholdName] = useState("");
  const [numAdults, setNumAdults] = useState(2);
  const [numChildren, setNumChildren] = useState(0);
  const [childAgeBands, setChildAgeBands] = useState<string[]>([]);

  // Step 2 - Food preferences
  const [cuisinesLiked, setCuisinesLiked] = useState<string[]>([]);
  const [cuisinesDisliked, setCuisinesDisliked] = useState<string[]>([]);
  const [dietary, setDietary] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [foodsToAvoid, setFoodsToAvoid] = useState<string[]>([]);
  const [healthGoal, setHealthGoal] = useState("Balanced family eating");

  // Step 3 - Logistics
  const [budget, setBudget] = useState("");
  const [cookingTolerance, setCookingTolerance] = useState("medium");
  const [takeoutFreq, setTakeoutFreq] = useState(1);
  const [groceryStore, setGroceryStore] = useState("");
  const [deliveryPref, setDeliveryPref] = useState("in-store");

  // Step 4 - Custom meals
  const [savedMeals, setSavedMeals] = useState<{ name: string; description: string; frequency: string }[]>([]);
  const [newMealName, setNewMealName] = useState("");
  const [newMealDesc, setNewMealDesc] = useState("");
  const [newMealFreq, setNewMealFreq] = useState("every_week");


  const toggleInList = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);
  };

  const addMeal = () => {
    const trimmed = newMealName.trim().slice(0, 200);
    if (!trimmed) return;
    setSavedMeals((prev) => [...prev, { name: trimmed, description: newMealDesc.trim().slice(0, 500), frequency: newMealFreq }]);
    setNewMealName("");
    setNewMealDesc("");
    setNewMealFreq("every_week");
  };

  const removeMeal = (idx: number) => {
    setSavedMeals((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleComplete = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const cleanedAgeBands = childAgeBands.slice(0, numChildren).filter(Boolean);
      const result = await createHouseholdIfMissing({
          owner_id: user.id,
          name: householdName || "My Family",
          num_adults: numAdults,
          num_children: numChildren,
          child_age_bands: cleanedAgeBands,
      });
      if (result.alreadyExists) {
        navigate("/planner", { replace: true });
        return;
      }
      const household = result.household;
      if (!household) throw new Error("Couldn't save your household. Please try again.");

      // Create preferences
      const { error: prefError } = await supabase
        .from("household_preferences")
        .insert({
          household_id: household.id,
          cuisines_liked: cuisinesLiked,
          cuisines_disliked: cuisinesDisliked,
          dietary_preferences: dietary,
          allergies,
          foods_to_avoid: foodsToAvoid,
          weekly_grocery_budget: parseBudgetInput(budget),
          cooking_time_tolerance: cookingTolerance,
          preferred_takeout_frequency: takeoutFreq,
          grocery_store: groceryStore || null,
          delivery_preference: deliveryPref,
          health_goal: healthGoal,
        });
      if (prefError) throw prefError;


      // Save custom meals
      if (savedMeals.length > 0) {
        const { error: mealsError } = await supabase
          .from("saved_meals")
          .insert(savedMeals.map((m) => ({
            household_id: household.id,
            meal_name: m.name,
            meal_description: m.description || null,
            frequency: m.frequency,
          })));
        if (mealsError) throw mealsError;
      }

      // Fire-and-forget welcome email for newly onboarded households; never block onboarding.
      void supabase.functions
        .invoke("send-welcome-email")
        .then(({ error }) => {
          if (error) console.error("[onboarding] welcome email failed:", error);
        })
        .catch((err) => {
          console.error("[onboarding] welcome email error:", err);
        });

      const completedAt = new Date().toISOString();
      void trackEvent("onboarding_completed", {
        household_id: household.id,
        completed_at: completedAt,
      });

      // Automatically generate the first plan from onboarding answers with sensible defaults.
      setGeneratingFirstPlan(true);
      setProgressStage("Picking dinners for your week");
      const jsDay = new Date().getDay();
      const todayDow = jsDay === 0 ? 6 : jsDay - 1;
      const planDefaults = {
        todayDow,
        takeoutFrequency: takeoutFreq,
        savedMealNames: savedMeals.map((m) => m.name),
      };
      const { apiSetup } = buildFastFirstPlanSetup(planDefaults);
      const localDate = getLocalDateString();
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const billingEnvironment = getStripeEnvironment();

      const stageTimer = window.setTimeout(() => {
        setProgressStage("Building recipes and your grocery list");
      }, 3500);

      try {
        const { data: planRes, error: genError } = await supabase.functions.invoke("generate-meal-plan", {
          body: {
            household_id: household.id,
            local_date: localDate,
            timezone,
            environment: billingEnvironment,
            setup: apiSetup,
          },
        });
        window.clearTimeout(stageTimer);
        if (genError || !planRes?.success) {
          throw genError || new Error("Could not generate your first plan");
        }
        void trackEvent("first_plan_created", {
          household_id: household.id,
          plan_id: planRes.plan_id ?? null,
          created_at: new Date().toISOString(),
          source: "auto_after_onboarding",
        });

        const nextWeekSetup = buildWeekendFollowUpPlanSetup(planDefaults);
        if (nextWeekSetup) {
          void (async () => {
            const { data: allowed, error: accessError } = await supabase.rpc("has_billing_access", {
              user_uuid: household.owner_id,
              check_env: billingEnvironment,
            });
            if (accessError || !allowed) return;
            const { data, error } = await supabase.functions.invoke("generate-meal-plan", {
              body: {
                household_id: household.id,
                local_date: localDate,
                timezone,
                environment: billingEnvironment,
                setup: nextWeekSetup.apiSetup,
              },
            });
            if (error || !data?.success) {
              console.error("[onboarding] automatic next-week plan failed:", error || data);
              return;
            }
            void trackEvent("first_plan_created", {
              household_id: household.id,
              plan_id: data.plan_id ?? null,
              created_at: new Date().toISOString(),
              source: "auto_next_week_after_weekend_onboarding",
            });
          })().catch((error) => {
            console.error("[onboarding] automatic next-week plan failed:", error);
          });
        }

        navigate("/planner", { replace: true, state: { firstPlanReady: true } });
      } catch (genErr) {
        window.clearTimeout(stageTimer);
        console.error("[onboarding] automatic first plan failed:", genErr);
        navigate("/planner", { replace: true, state: { firstPlanFailed: true } });
      }
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
      setGeneratingFirstPlan(false);
    } finally {
      setLoading(false);
    }
  };


  const canProceed = () => {
    if (step === 0) return true;
    if (step === 1) return true;
    if (step === 2) return true;
    if (step === 3) return true;
    return true;
  };

  if (generatingFirstPlan) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-6 text-center">
        <div className="max-w-sm w-full space-y-6">
          <Logo size="sm" className="mx-auto" />
          <div className="w-10 h-10 mx-auto border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <div className="space-y-2">
            <h1 className="text-2xl font-serif font-semibold text-foreground">
              Putting your week together
            </h1>
            <p className="text-sm text-muted-foreground">
              {progressStage}. This usually takes a few seconds.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Progress bar */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-background border-b border-border">
        <div className="container max-w-2xl px-4 py-4">
          <Logo size="sm" className="mb-3" />
          <div className="flex gap-2">
            {STEPS.map((_, i) => (
              <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= step ? "bg-primary" : "bg-muted"}`} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-2">Step {step + 1} of {STEPS.length} · {STEPS[step].title}</p>
        </div>
      </div>

      <div className="flex-1 pt-28 pb-24 px-4">
        <div className="container max-w-2xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.3 }}
            >
              <h2 className="text-2xl md:text-3xl font-serif font-semibold mb-2">{STEPS[step].title}</h2>
              <p className="text-muted-foreground mb-8">{STEPS[step].desc}</p>

              {step === 0 && (
                <div className="space-y-6">
                  <div>
                    <Label htmlFor="hhName">Household name</Label>
                    <Input id="hhName" value={householdName} onChange={(e) => setHouseholdName(e.target.value)} placeholder="The Johnsons" className="mt-1.5 max-w-sm" />
                  </div>
                  <div className="grid grid-cols-2 gap-4 max-w-sm">
                    <div>
                      <Label>Adults</Label>
                      <div className="flex items-center gap-3 mt-1.5">
                        <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setNumAdults(Math.max(1, numAdults - 1))}>−</Button>
                        <span className="text-lg font-medium w-8 text-center">{numAdults}</span>
                        <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setNumAdults(numAdults + 1)}>+</Button>
                      </div>
                    </div>
                    <div>
                      <Label>Children</Label>
                      <div className="flex items-center gap-3 mt-1.5">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-9 w-9"
                          onClick={() => {
                            const next = Math.max(0, numChildren - 1);
                            setNumChildren(next);
                            setChildAgeBands((prev) => syncChildAgeBandSlots(prev, next));
                          }}
                        >−</Button>
                        <span className="text-lg font-medium w-8 text-center">{numChildren}</span>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-9 w-9"
                          onClick={() => {
                            const next = numChildren + 1;
                            setNumChildren(next);
                            setChildAgeBands((prev) => syncChildAgeBandSlots(prev, next));
                          }}
                        >+</Button>
                      </div>
                    </div>
                  </div>
                  {numChildren > 0 && (
                    <div className="space-y-3 max-w-md">
                      <div>
                        <Label>Children's ages</Label>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          We'll adjust textures, spice levels, and portions to fit each child.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {Array.from({ length: numChildren }).map((_, idx) => (
                          <div key={idx} className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Child {idx + 1}</Label>
                            <Select
                              value={childAgeBands[idx] || ""}
                              onValueChange={(val) => {
                                setChildAgeBands((prev) => {
                                  const next = syncChildAgeBandSlots(prev, numChildren);
                                  next[idx] = val;
                                  return next;
                                });
                              }}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select age band" />
                              </SelectTrigger>
                              <SelectContent>
                                {CHILD_AGE_BANDS.map((band) => (
                                  <SelectItem key={band} value={band}>{band}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {step === 1 && (
                <div className="space-y-8">
                  <div>
                    <Label className="text-base font-medium">Cuisines your family likes</Label>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {CUISINES.map((c) => (
                        <button
                          key={c}
                          onClick={() => toggleInList(cuisinesLiked, c, setCuisinesLiked)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            cuisinesLiked.includes(c) ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label className="text-base font-medium">Cuisines to avoid</Label>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {CUISINES.map((c) => (
                        <button
                          key={c}
                          onClick={() => toggleInList(cuisinesDisliked, c, setCuisinesDisliked)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            cuisinesDisliked.includes(c) ? "bg-destructive text-destructive-foreground border-destructive" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label className="text-base font-medium">Dietary preferences</Label>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {DIETARY.map((d) => (
                        <button
                          key={d}
                          onClick={() => toggleInList(dietary, d, setDietary)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            dietary.includes(d) ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <Label className="text-base font-medium">Allergies</Label>
                    <p className="text-sm text-muted-foreground mt-1">Select presets or add your own</p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {ALLERGIES.map((a) => (
                        <button
                          key={a}
                          onClick={() => toggleInList(allergies, a, setAllergies)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            allergies.includes(a) ? "bg-destructive text-destructive-foreground border-destructive" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {a}
                        </button>
                      ))}
                      {allergies.filter(a => !ALLERGIES.includes(a)).map((a) => (
                        <button
                          key={a}
                          onClick={() => setAllergies(allergies.filter(x => x !== a))}
                          className="px-4 py-2 rounded-full text-sm border bg-destructive text-destructive-foreground border-destructive flex items-center gap-1.5"
                        >
                          ⚠️ {a} <X className="w-3.5 h-3.5" />
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2 mt-3 max-w-sm">
                      <Input
                        placeholder="Add custom allergy..."
                        maxLength={50}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const val = (e.target as HTMLInputElement).value.trim();
                            if (val && !allergies.includes(val)) {
                              setAllergies([...allergies, val]);
                              (e.target as HTMLInputElement).value = "";
                            }
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-base font-medium">Foods to avoid</Label>
                    <p className="text-sm text-muted-foreground mt-1">Select presets or add your own</p>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {FOODS_TO_AVOID.map((f) => (
                        <button
                          key={f}
                          onClick={() => toggleInList(foodsToAvoid, f, setFoodsToAvoid)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            foodsToAvoid.includes(f) ? "bg-destructive text-destructive-foreground border-destructive" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          🚫 {f}
                        </button>
                      ))}
                      {foodsToAvoid.filter(f => !FOODS_TO_AVOID.includes(f)).map((f) => (
                        <button
                          key={f}
                          onClick={() => setFoodsToAvoid(foodsToAvoid.filter(x => x !== f))}
                          className="px-4 py-2 rounded-full text-sm border bg-destructive text-destructive-foreground border-destructive flex items-center gap-1.5"
                        >
                          🚫 {f} <X className="w-3.5 h-3.5" />
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2 mt-3 max-w-sm">
                      <Input
                        placeholder="Add custom food..."
                        maxLength={50}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const val = (e.target as HTMLInputElement).value.trim();
                            if (val && !foodsToAvoid.includes(val)) {
                              setFoodsToAvoid([...foodsToAvoid, val]);
                              (e.target as HTMLInputElement).value = "";
                            }
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-base font-medium">Health goal</Label>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {HEALTH_GOALS.map((g) => (
                        <button
                          key={g}
                          onClick={() => setHealthGoal(g)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            healthGoal === g ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <div className="max-w-sm">
                    <Label htmlFor="onboarding-budget">Weekly grocery budget ($)</Label>
                    <Input
                      id="onboarding-budget"
                      type="text"
                      inputMode="decimal"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="e.g. 150"
                      className="mt-1.5"
                    />
                  </div>
                  <div>
                    <Label className="text-base font-medium">Cooking time tolerance</Label>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {COOKING_TOLERANCES.map((t) => (
                        <button
                          key={t.value}
                          onClick={() => setCookingTolerance(t.value)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            cookingTolerance === t.value ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="max-w-sm">
                    <Label>Preferred takeout nights per week</Label>
                    <div className="flex items-center gap-3 mt-1.5">
                      <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setTakeoutFreq(Math.max(0, takeoutFreq - 1))}>−</Button>
                      <span className="text-lg font-medium w-8 text-center">{takeoutFreq}</span>
                      <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setTakeoutFreq(Math.min(7, takeoutFreq + 1))}>+</Button>
                    </div>
                  </div>
                  <div className="max-w-sm">
                    <Label>Preferred grocery store</Label>
                    <Input value={groceryStore} onChange={(e) => setGroceryStore(e.target.value)} placeholder="Whole Foods, Trader Joe's, etc." className="mt-1.5" />
                  </div>
                  <div>
                    <Label className="text-base font-medium">Grocery preference</Label>
                    <div className="flex gap-2 mt-3">
                      {[{ v: "in-store", l: "In-store shopping" }, { v: "delivery", l: "Delivery" }, { v: "pickup", l: "Curbside pickup" }].map((o) => (
                        <button
                          key={o.v}
                          onClick={() => setDeliveryPref(o.v)}
                          className={`px-4 py-2 rounded-full text-sm border transition-colors ${
                            deliveryPref === o.v ? "bg-primary text-primary-foreground border-primary" : "bg-background text-foreground border-border hover:bg-muted"
                          }`}
                        >
                          {o.l}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-6">
                  <p className="text-sm text-muted-foreground mb-4">
                    Add the meals your family already loves. We'll work them into the rotation so you stop re-deciding dinner from scratch every week. Optional — add more anytime.
                  </p>

                  {/* Add meal form */}
                  <div className="space-y-3 max-w-md">
                    <Input
                      value={newMealName}
                      onChange={(e) => setNewMealName(e.target.value)}
                      placeholder="Meal name, e.g. Grandma's Lasagna"
                      maxLength={200}
                      onKeyDown={(e) => { if (e.key === "Enter") addMeal(); }}
                    />
                    <Input
                      value={newMealDesc}
                      onChange={(e) => setNewMealDesc(e.target.value)}
                      placeholder="Brief description (optional)"
                      maxLength={500}
                      onKeyDown={(e) => { if (e.key === "Enter") addMeal(); }}
                    />
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-muted-foreground shrink-0" />
                      <Select value={newMealFreq} onValueChange={setNewMealFreq}>
                        <SelectTrigger className="h-10 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="every_week">Every week</SelectItem>
                          <SelectItem value="every_other_week">Every other week</SelectItem>
                          <SelectItem value="once_a_month">Once a month</SelectItem>
                          <SelectItem value="occasionally">Occasionally</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button variant="outline" onClick={addMeal} disabled={!newMealName.trim()} className="gap-2">
                      <Plus className="w-4 h-4" /> Add meal
                    </Button>
                  </div>

                  {/* Saved meals list */}
                  {savedMeals.length > 0 && (
                    <div className="space-y-2 mt-6">
                      <Label className="text-base font-medium">Your meals ({savedMeals.length})</Label>
                      {savedMeals.map((m, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 rounded-xl border border-border bg-background">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm text-foreground truncate">{m.name}</p>
                            {m.description && <p className="text-xs text-muted-foreground truncate">{m.description}</p>}
                            <p className="text-xs text-muted-foreground mt-0.5 capitalize">{m.frequency.replace(/_/g, " ")}</p>
                          </div>
                          <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => removeMeal(i)}>
                            <X className="w-3.5 h-3.5 text-muted-foreground" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Bottom nav */}
      <div className="fixed bottom-0 left-0 right-0 bg-background border-t border-border py-4 px-4">
        <div className="container max-w-2xl flex justify-between">
          <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>
            <ArrowLeft className="w-4 h-4 mr-1" /> Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={() => setStep(step + 1)} disabled={!canProceed()}>
              Next <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={handleComplete} disabled={loading}>
              {loading ? "Setting up..." : "Decide the week for me"} <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Onboarding;

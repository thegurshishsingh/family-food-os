import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useHousehold } from "@/hooks/useHousehold";
import AppLayout from "@/components/AppLayout";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { ChefHat, RefreshCw, ArrowRight, CalendarDays } from "lucide-react";
import SwipeCoachMark from "@/components/planner/SwipeCoachMark";
import RealityScore from "@/components/planner/RealityScore";
import WhatWeLearnedCard from "@/components/planner/WhatWeLearnedCard";
import TimeSavedRecap from "@/components/planner/TimeSavedRecap";
import DayCard from "@/components/planner/DayCard";
import SwapMealDialog, { type MealSuggestion } from "@/components/planner/SwapMealDialog";
import DailyDinnerCard from "@/components/planner/DailyDinnerCard";
import MobileReorderSheet from "@/components/planner/MobileReorderSheet";
import MealSearch from "@/components/planner/MealSearch";
import WeeklyInsights from "@/components/planner/WeeklyInsights";
import WeeklyDinnerProgress from "@/components/planner/WeeklyDinnerProgress";
import MomentumCard from "@/components/planner/MomentumCard";
import TonightsEasiestWin from "@/components/planner/TonightsEasiestWin";

import NotificationsNudge from "@/components/planner/NotificationsNudge";
import HomeScreenSetupCard from "@/components/planner/HomeScreenSetupCard";
import WeeklyPlanSetup, { type PlanSetupData, type SavedMealOption } from "@/components/planner/WeeklyPlanSetup";
import PlanTypeChooser from "@/components/planner/PlanTypeChooser";
import RetroCheckInDialog from "@/components/planner/RetroCheckInDialog";
import { DAYS, type PlanDay, type WeeklyPlan, type FeedbackType, type MealMode } from "@/components/planner/types";
import { resolvePerServingMacros } from "@/lib/nutrition";
import { staleLeftoverNotice } from "../../supabase/functions/_shared/leftoverFollow";
import { formatStartDay, formatWeekRange, getLocalDateString, getMondayForDate, isPlanCurrentWeek, isPlanFutureWeek } from "@/lib/weekDates";
import { countSetupNights } from "@/lib/nightCounts";
import { toPossessive } from "@/lib/possessive";
import { PlannerSkeleton } from "@/components/PageSkeletons";
import { trackEvent } from "@/lib/analytics";
import { fetchLoggedDinners, loggedPlanDayIds } from "@/lib/loggedDinners";
import { planConflictMessage, readPlanConflict } from "@/lib/planConflict";
import { buildFastFirstPlanSetup } from "@/lib/fastFirstPlan";
import { getOneTapPlanCase, type OneTapPlanCase } from "@/lib/nextWeekOneTap";
import NextWeekOneTapCard from "@/components/planner/NextWeekOneTapCard";
import WeekRecapCard from "@/components/planner/WeekRecapCard";
import { useWeekRecap } from "@/hooks/useWeekRecap";
import { addDaysToDateString } from "@/lib/weekDates";
import { isCheckInFirst, weekSwitchLabel, weekToOpen } from "@/lib/plannerLayout";
import { useBilling, useRefreshBillingAfterCheckout } from "@/hooks/useBilling";
import { getStripeEnvironment } from "@/lib/stripe";
import { isBillingRequiredError } from "@/lib/billingErrors";
import { TrialPickerDialog } from "@/components/billing/TrialPickerDialog";
import { ManageBillingButton } from "@/components/billing/ManageBillingButton";
import { trackOnce } from "@/lib/metaPixel";

type PlanType = "full_week" | "partial_week" | null;

/**
 * Keeps saved per-serving macros stable; ingredient-derived values are only
 * a fallback for meals missing nutrition, never a legacy-plan rescaling.
 */
const withPerServingNutrition = (day: PlanDay, householdServings: number): PlanDay => {
  const m = resolvePerServingMacros(day, day.ingredients as any, householdServings);
  return {
    ...day,
    calories: m.calories || null,
    protein_g: m.protein_g || null,
    carbs_g: m.carbs_g || null,
    fat_g: m.fat_g || null,
    fiber_g: m.fiber_g || null,
  };
};

const Planner = () => {
  const { user } = useAuth();
  const { household, preferences, loading: hhLoading, refresh: refreshHousehold } = useHousehold();
  const billing = useBilling();
  const billingEnvironment = getStripeEnvironment();
  const [trialPickerOpen, setTrialPickerOpen] = useState(false);
  const [firstPlanTrialPending, setFirstPlanTrialPending] = useState(false);
  const householdSize = household ? Math.max(1, (household.num_adults || 0) + (household.num_children || 0)) : 4;
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [days, setDays] = useState<PlanDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [dayFeedback, setDayFeedback] = useState<Record<string, FeedbackType>>({});
  const [swappingDay, setSwappingDay] = useState<string | null>(null);
  const [draggedDayId, setDraggedDayId] = useState<string | null>(null);
  const [dragOverDayId, setDragOverDayId] = useState<string | null>(null);
  const [checkedInDays, setCheckedInDays] = useState<Set<string>>(new Set());
  const [savedMealNames, setSavedMealNames] = useState<Set<string>>(new Set());
  const [savedMealsList, setSavedMealsList] = useState<SavedMealOption[]>([]);
  const [swapSuggestions, setSwapSuggestions] = useState<MealSuggestion[]>([]);
  const [swapDialogOpen, setSwapDialogOpen] = useState(false);
  const [swapDayContext, setSwapDayContext] = useState<PlanDay | null>(null);
  const [confirmingSwap, setConfirmingSwap] = useState(false);
  const [regeneratingSwap, setRegeneratingSwap] = useState(false);
  const [previewingCustom, setPreviewingCustom] = useState(false);
  const [customPreviewMeal, setCustomPreviewMeal] = useState<MealSuggestion | null>(null);
  const [reorderSheetOpen, setReorderSheetOpen] = useState(false);
  const [needsNewPlan, setNeedsNewPlan] = useState(false);
  const [hasAnyPriorPlan, setHasAnyPriorPlan] = useState(false);
  const [hasNextWeekPlan, setHasNextWeekPlan] = useState(false);
  const [hasThisWeekPlan, setHasThisWeekPlan] = useState(false);
  // The week the family is looking at; reloads stay on it. Unset until the first load decides.
  const viewedWeekRef = useRef<string | undefined>(undefined);
  const [adjustingOneTap, setAdjustingOneTap] = useState<OneTapPlanCase | null>(null);
  const [showReplanSetup, setShowReplanSetup] = useState(false);
  const [showReplanConfirm, setShowReplanConfirm] = useState(false);
  const [generationMessage, setGenerationMessage] = useState("");
  const [firstPlanFallbackNotice, setFirstPlanFallbackNotice] = useState(false);
  const [carriedMeals, setCarriedMeals] = useState<{ id: string; meal_name: string }[]>([]);
  const [retroCheckinDay, setRetroCheckinDay] = useState<PlanDay | null>(null);
  const { recap: weekRecap, weekStart: recapWeekStart, dismiss: dismissRecap } = useWeekRecap(household?.id, checkedInDays);

  // Smart week detection state
  const [showPlanTypeChooser, setShowPlanTypeChooser] = useState(false);
  const [selectedPlanType, setSelectedPlanType] = useState<PlanType>(null);
  const [planningDays, setPlanningDays] = useState<number[] | undefined>(undefined);
  const [planLabel, setPlanLabel] = useState<string | undefined>(undefined);

  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const checkoutSucceeded = searchParams.get("checkout") === "success";
  const checkoutSessionId = searchParams.get("session_id");
  useRefreshBillingAfterCheckout(searchParams.get("checkout") === "success", billing.refresh);
  useEffect(() => {
    if (!checkoutSucceeded || billing.gift || billing.subscription?.status !== "trialing") return;
    trackOnce(`start_trial_${checkoutSessionId ?? billing.subscription.id}`, "StartTrial", { value: 0, currency: "USD" });
  }, [checkoutSucceeded, checkoutSessionId, billing.gift, billing.subscription?.status, billing.subscription?.id]);

  // Handle handoff from automatic first-plan generation after onboarding.
  useEffect(() => {
    const state = location.state as { firstPlanReady?: boolean; firstPlanFailed?: boolean } | null;
    if (!state) return;
    if (state.firstPlanReady) {
      setGenerationMessage("Your week is ready.");
      setFirstPlanTrialPending(true);
    } else if (state.firstPlanFailed) {
      setFirstPlanFallbackNotice(true);
      setShowReplanSetup(true);
    }
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate]);

  useEffect(() => {
    if (!firstPlanTrialPending || !plan || billing.loading) return;
    if (!billing.error && !billing.access.allowed) setTrialPickerOpen(true);
    setFirstPlanTrialPending(false);
  }, [billing.access.allowed, billing.error, billing.loading, firstPlanTrialPending, plan]);

  const jsDay = new Date().getDay();
  const actualTodayDow = jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun

  // Persisted "focus day" — restored from URL (?day=) or localStorage on refresh.
  // Falls back to the real current day of week.
  const parseDow = (v: string | null): number | null => {
    if (v === null) return null;
    const n = parseInt(v, 10);
    return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
  };
  const urlDay = parseDow(searchParams.get("day"));
  const storedDay = typeof window !== "undefined" ? parseDow(localStorage.getItem("planner:focusDay")) : null;
  const todayDow = urlDay ?? storedDay ?? actualTodayDow;
  const remainingDaysInWeek = 7 - todayDow; // including today

  // Keep URL + localStorage in sync with the real current day on mount / day rollover.
  useEffect(() => {
    if (urlDay === null) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("day", String(actualTodayDow));
        return next;
      }, { replace: true });
    }
    try { localStorage.setItem("planner:focusDay", String(urlDay ?? actualTodayDow)); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actualTodayDow, urlDay]);


  useEffect(() => {
    if (hhLoading || !household) return;
    void Promise.all([loadPlan(), loadSavedMealNames(), loadCarriedMeals()]);
  }, [household, hhLoading]);

  const loadCarriedMeals = async () => {
    if (!household) return;
    const { data } = await supabase
      .from("carried_meals")
      .select("id, meal_name")
      .eq("household_id", household.id)
      .is("used_in_plan_id", null)
      .order("created_at", { ascending: true });
    setCarriedMeals((data as { id: string; meal_name: string }[]) ?? []);
  };

  const loadSavedMealNames = async () => {
    if (!household) return;
    const { data } = await supabase
      .from("saved_meals")
      .select("id, meal_name, meal_description, frequency, include_in_plan")
      .eq("household_id", household.id);
    if (data) {
      setSavedMealNames(new Set(
        data.filter((m: any) => m.include_in_plan).map((m: any) => m.meal_name.toLowerCase())
      ));
      setSavedMealsList(
        data.filter((m: any) => m.include_in_plan).map((m: any) => ({
          id: m.id,
          meal_name: m.meal_name,
          meal_description: m.meal_description,
          frequency: m.frequency,
        }))
      );
    }
  };

  const isCurrentWeekPlan = (planWeekStart: string) => {
    const now = new Date();
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diff);
    // Use local date parts to avoid UTC timezone offset issues
    const y = monday.getFullYear();
    const m = String(monday.getMonth() + 1).padStart(2, "0");
    const d = String(monday.getDate()).padStart(2, "0");
    const mondayStr = `${y}-${m}-${d}`;
    return planWeekStart >= mondayStr;
  };

  const loadPlan = async (requestedWeek?: string) => {
    if (!household) return;
    // Calculate this week's Monday string
    const now = new Date();
    const dayNow = now.getDay();
    const diffNow = dayNow === 0 ? -6 : 1 - dayNow;
    const thisMonday = new Date(now);
    thisMonday.setDate(now.getDate() + diffNow);
    const thisMondayStr = `${thisMonday.getFullYear()}-${String(thisMonday.getMonth() + 1).padStart(2, "0")}-${String(thisMonday.getDate()).padStart(2, "0")}`;
    const nextMonday = new Date(thisMonday);
    nextMonday.setDate(nextMonday.getDate() + 7);
    const { data: planHistory, error: historyError } = await supabase
      .from("weekly_plans")
      .select("week_start")
      .eq("household_id", household.id);
    if (historyError) {
      toast({ variant: "destructive", title: "Could not load plans", description: historyError.message });
      setLoading(false);
      return;
    }
    const hadPlan = (planHistory?.length ?? 0) > 0;
    setHasAnyPriorPlan(hadPlan);
    const nextMondayStr = getLocalDateString(nextMonday);
    const nextWeekExists = planHistory?.some((p) => p.week_start === nextMondayStr) ?? false;
    setHasNextWeekPlan(nextWeekExists);
    setHasThisWeekPlan(planHistory?.some((p) => p.week_start === thisMondayStr) ?? false);
    const firstOpen = !requestedWeek && !viewedWeekRef.current;
    if (requestedWeek) viewedWeekRef.current = requestedWeek;
    const targetWeek = requestedWeek ?? viewedWeekRef.current ?? thisMondayStr;

    // First try to find a plan for exactly this week
    let { data: plans } = await supabase
      .from("weekly_plans")
      .select("*")
      .eq("household_id", household.id)
      .eq("week_start", targetWeek)
      .order("created_at", { ascending: false })
      .limit(1);

    // If no exact match, fall back to the most recent plan that is current or future
    if (!plans || plans.length === 0) {
      const result = await supabase
        .from("weekly_plans")
        .select("*")
        .eq("household_id", household.id)
        .gte("week_start", thisMondayStr)
        .order("week_start", { ascending: true })
        .limit(1);
      plans = result.data;
    }

    if (plans && plans.length > 0) {
      const p = plans[0] as any;
      const isCurrent = isCurrentWeekPlan(p.week_start);

      if (!isCurrent) {
        setNeedsNewPlan(true);
        setPlan(null);
        setDays([]);
        if (!hadPlan) triggerSmartWeekDetection();
        setLoading(false);
        return;
      }

      setPlan(p);
      setNeedsNewPlan(false);
      const { data: planDays } = await supabase
        .from("plan_days")
        .select("*")
        .eq("plan_id", p.id)
        .order("day_of_week");
      if (planDays) {
        setDays((planDays as unknown as PlanDay[]).map((d) => withPerServingNutrition(d, householdSize)));
        const dayIds = planDays.map((d: any) => d.id);

        // Ratings are read for the Rate badge only; coverage comes from logged_dinners.
        const [fbResult, loggedRows] = await Promise.all([
          supabase
            .from("meal_feedback")
            .select("plan_day_id, feedback")
            .eq("household_id", household.id)
            .in("plan_day_id", dayIds),
          fetchLoggedDinners(household.id),
        ]);

        if (fbResult.data) {
          const fbMap: Record<string, FeedbackType> = {};
          fbResult.data.forEach((f: any) => { if (f.plan_day_id) fbMap[f.plan_day_id] = f.feedback; });
          setDayFeedback(fbMap);
        }
        const loggedIds = loggedPlanDayIds(p.week_start, planDays as any[], loggedRows ?? []);
        setCheckedInDays(loggedIds);
        if (firstOpen && p.week_start === thisMondayStr) {
          viewedWeekRef.current = thisMondayStr;
          const open = weekToOpen({
            todayDow: actualTodayDow,
            thisWeekStart: thisMondayStr,
            nextWeekExists,
            remainingUnloggedDows: planDays.filter((d: any) => !loggedIds.has(d.id)).map((d: any) => d.day_of_week),
          });
          if (open !== thisMondayStr) return loadPlan(open);
        }
      }
    } else {
      setNeedsNewPlan(true);
      setPlan(null);
      setDays([]);
      if (!hadPlan) triggerSmartWeekDetection();
    }
    setLoading(false);
  };

  const triggerSmartWeekDetection = () => {
    // Case A: 4+ days remaining (Mon-Wed) → auto show partial week setup
    if (remainingDaysInWeek >= 4) {
      const partialDays = Array.from({ length: remainingDaysInWeek }, (_, i) => todayDow + i);
      setPlanningDays(partialDays);
      setPlanLabel(`the next ${remainingDaysInWeek} days`);
      setSelectedPlanType("partial_week");
      setShowPlanTypeChooser(false);
    } else {
      // Case B: 3 or fewer days (Thu-Sun) → show choice modal
      // Always show chooser, but highlight saved preference
      setShowPlanTypeChooser(true);
      setSelectedPlanType(null);
    }
  };

  const handleChooseFullWeek = () => {
    setShowPlanTypeChooser(false);
    setSelectedPlanType("full_week");
    setPlanningDays(undefined);
    setPlanLabel(undefined);
    savePlanPreference("full_week");
  };

  const handleChoosePartialWeek = () => {
    setShowPlanTypeChooser(false);
    setSelectedPlanType("partial_week");
    const partialDays = Array.from({ length: remainingDaysInWeek }, (_, i) => todayDow + i);
    setPlanningDays(partialDays);
    setPlanLabel(`the next ${remainingDaysInWeek} days`);
    savePlanPreference("partial_week");
  };

  const savePlanPreference = async (pref: string) => {
    if (!household) return;
    await supabase
      .from("household_preferences")
      .update({ plan_preference: pref } as any)
      .eq("household_id", household.id);
  };

  /** Shows the dinner as logged at once, then re-reads coverage from logged_dinners. */
  const markLogged = (dayId: string) => {
    setCheckedInDays((prev) => new Set([...prev, dayId]));
    if (!household || !plan) return;
    const weekStart = plan.week_start;
    const currentDays = days;
    void fetchLoggedDinners(household.id).then((rows) => {
      if (rows) setCheckedInDays(loggedPlanDayIds(weekStart, currentDays, rows));
    });
  };

  const submitFeedback = async (day: PlanDay, feedback: FeedbackType) => {
    if (!household || !day.meal_name) return;
    setDayFeedback((prev) => ({ ...prev, [day.id]: feedback }));
    const { error } = await supabase.from("meal_feedback").insert({
      household_id: household.id,
      plan_day_id: day.id,
      meal_name: day.meal_name,
      feedback,
    });
    if (error) {
      toast({ variant: "destructive", title: "Feedback failed", description: error.message });
      setDayFeedback((prev) => { const n = { ...prev }; delete n[day.id]; return n; });
    } else {
      markLogged(day.id);
      toast({ title: "Feedback saved", description: `Marked "${day.meal_name}" as ${feedback.replace("_", " ")}` });
      if (feedback === "loved" && day.meal_name) {
        const { data: existing } = await supabase
          .from("saved_meals")
          .select("id")
          .eq("household_id", household.id)
          .eq("meal_name", day.meal_name)
          .maybeSingle();
        if (!existing) {
          const { error: saveErr } = await supabase.from("saved_meals").insert({
            household_id: household.id,
            meal_name: day.meal_name,
            meal_description: day.meal_description || null,
            include_in_plan: true,
            frequency: "every_week",
          });
          if (!saveErr) {
            toast({ title: "⭐ Saved to Your Meals!", description: `"${day.meal_name}" will now appear in future plans.` });
            setSavedMealNames((prev) => new Set([...prev, day.meal_name!.toLowerCase()]));
          }
        }
      }
    }
  };

  const generatePlan = async (setupData?: PlanSetupData, isReplan?: boolean, oneTapCase?: OneTapPlanCase) => {
    if (!household || generating) return;
    const isFirstPlan = !hasAnyPriorPlan;
    if (!isFirstPlan && !billing.loading && !billing.error && !billing.access.allowed) {
      setTrialPickerOpen(true);
      return;
    }
    setGenerating(true);
    try {
      const body: any = {
        household_id: household.id,
        local_date: getLocalDateString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        environment: billingEnvironment,
      };
      if (setupData) {
        body.setup = {
          takeout_days: setupData.takeoutDays,
          dine_out_days: setupData.dineOutDays,
          leftover_days: setupData.leftoverDays,
          special_meals: setupData.specialMeals,
          week_intensity: setupData.weekIntensity,
          locked_saved_meals: setupData.lockedSavedMeals,
          saved_meal_day_assignments: setupData.savedMealDayAssignments,
          week_context_tags: setupData.weekContextTags,
          is_replan: setupData.weekTarget ? setupData.weekTarget === "replace_rest" : !!isReplan,
        };
        if (setupData.weekTarget === "next_week") body.setup.target_week = "next";
        if (setupData.weekTarget === "replace_rest") body.replace_confirmed = true;
        if (setupData.partialWeek && !setupData.weekTarget) {
          body.setup.partial_week = setupData.partialWeek;
        }
      }
      const { data, error } = await supabase.functions.invoke("generate-meal-plan", { body });
      if (error) {
        if (await isBillingRequiredError(error)) {
          setTrialPickerOpen(true);
          return;
        }
        const conflict = await readPlanConflict(error);
        if (conflict) throw new Error(planConflictMessage(conflict));
        throw error;
      }
      if (!data?.success) throw new Error(data?.error || "Could not generate your plan");

      if (oneTapCase) {
        void trackEvent("plan_created_one_tap", {
          household_id: household.id,
          plan_id: data.plan_id,
          case: oneTapCase,
        });
      } else if (!plan) {
        void trackEvent("first_plan_created", {
          household_id: household.id,
          plan_id: data?.plan_id ?? null,
          created_at: new Date().toISOString(),
          source: "wizard",
        });
      }
      setFirstPlanFallbackNotice(false);

      // Build generation message
      if (oneTapCase === "upcoming_week" || setupData?.weekTarget === "next_week") {
        setGenerationMessage("Next week is ready. It starts Monday.");
      } else if (setupData?.weekTarget === "replace_rest") {
        setGenerationMessage("The rest of this week is replanned. Your logged dinners are kept.");
      } else if (setupData?.partialWeek) {
        setGenerationMessage(`Your ${setupData.partialWeek.dayCount}-day plan is ready. Quick meals to get you through the week.`);
      } else if (setupData) {
        const counts = countSetupNights({
          totalDays: setupData.partialWeek?.dayCount || 7,
          takeoutDays: setupData.takeoutDays,
          dineOutDays: setupData.dineOutDays,
          leftoverDays: setupData.leftoverDays,
        });
        const parts = [`${counts.cook} cook night${counts.cook !== 1 ? "s" : ""}`];
        if (counts.leftovers > 0) parts.push(`${counts.leftovers} leftover night${counts.leftovers !== 1 ? "s" : ""}`);
        if (counts.takeout > 0) parts.push(`${counts.takeout} takeout night${counts.takeout !== 1 ? "s" : ""}`);
        if (counts.dineOut > 0) parts.push(`${counts.dineOut} dine-out night${counts.dineOut !== 1 ? "s" : ""}`);
        setGenerationMessage(`Your week is ready. ${parts.join(", ")} planned.`);
      } else {
        setGenerationMessage("Your weekly plan is ready.");
      }

      const madeNextWeek = oneTapCase === "upcoming_week" || setupData?.weekTarget === "next_week";
      const thisMondayForLoad = getMondayForDate(getLocalDateString());
      // Open the week that was just created, so "Next week is ready" shows next week.
      await Promise.all([
        loadPlan(madeNextWeek ? addDaysToDateString(thisMondayForLoad, 7) : thisMondayForLoad),
        refreshHousehold(),
        loadCarriedMeals(),
      ]);
      if (isFirstPlan) setFirstPlanTrialPending(true);
      setAdjustingOneTap(null);
      const nextWeekMade = oneTapCase === "upcoming_week" || setupData?.weekTarget === "next_week";
      toast({ title: nextWeekMade ? "Next week is ready. It starts Monday." : "Your week is ready", description: nextWeekMade ? undefined : setupData?.weekTarget === "replace_rest" ? "The days still ahead are replanned. Logged dinners are kept." : setupData?.partialWeek ? "Your plan for the rest of the week is ready." : "Your weekly meal plan is ready." });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Generation failed", description: err.message });
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (generationMessage) {
      const t = setTimeout(() => setGenerationMessage(""), 8000);
      return () => clearTimeout(t);
    }
  }, [generationMessage]);

  const requireTrialForSwap = (): boolean => {
    if (!billing.loading && !billing.error && !billing.access.allowed) {
      setTrialPickerOpen(true);
      return true;
    }
    return false;
  };

  /** Leftover nights the server rewrote to follow a swapped dinner. */
  const applyLeftoverUpdates = (updates?: any[]) => {
    if (!Array.isArray(updates) || updates.length === 0) return;
    setDays((prev) =>
      prev.map((d) => {
        const u = updates.find((x) => x?.id === d.id);
        return u ? withPerServingNutrition({ ...d, ...u }, householdSize) : d;
      }),
    );
  };

  /** A leftover night whose dinner was moved away gets one quick dinner of its own. */
  const replaceOrphanedLeftovers = async (dayIds: string[]) => {
    if (!household) return;
    for (const dayId of dayIds) {
      const dow = days.find((d) => d.id === dayId)?.day_of_week;
      try {
        const { data, error } = await supabase.functions.invoke("swap-meal", {
          body: {
            plan_day_id: dayId,
            household_id: household.id,
            environment: billingEnvironment,
            action: "replace_leftover",
            local_date: getLocalDateString(),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
        });
        if (error) throw error;
        if (!data?.meal) continue;
        const meal = data.meal;
        setDays((prev) =>
          prev.map((d) =>
            d.id === dayId
              ? withPerServingNutrition({ ...d, meal_mode: "cook", meal_name: meal.meal_name, meal_description: meal.meal_description ?? null, cuisine_type: meal.cuisine_type || null, prep_time_minutes: meal.prep_time_minutes || null, calories: meal.calories ?? null, protein_g: meal.protein_g ?? null, carbs_g: meal.carbs_g ?? null, fat_g: meal.fat_g ?? null, fiber_g: meal.fiber_g ?? null, ingredients: meal.ingredients || null, instructions: meal.instructions || null, notes: null }, householdSize)
              : d,
          ),
        );
        if (data.notice) toast({ title: "Plan updated", description: `${data.notice} Grocery list updated.` });
      } catch {
        if (dow != null) toast({ title: "One night needs a look", description: staleLeftoverNotice(dow) });
      }
    }
  };

  const swapMeal = async (day: PlanDay) => {
    if (!household || requireTrialForSwap()) return;
    setSwappingDay(day.id);
    setSwapDayContext(day);
    try {
      const { data, error } = await supabase.functions.invoke("swap-meal", {
        body: { plan_day_id: day.id, household_id: household.id, environment: billingEnvironment },
      });
      if (error) throw error;
      if (data?.suggestions?.length) {
        setSwapSuggestions(data.suggestions);
        setSwapDialogOpen(true);
      } else {
        toast({ variant: "destructive", title: "No suggestions returned" });
      }
    } catch (err: any) {
      if (await isBillingRequiredError(err)) {
        setTrialPickerOpen(true);
        return;
      }
      toast({ variant: "destructive", title: "Swap failed", description: err.message });
    } finally {
      setSwappingDay(null);
    }
  };

  const confirmSwapMeal = async (meal: MealSuggestion) => {
    if (!household || !swapDayContext || requireTrialForSwap()) return;
    setConfirmingSwap(true);
    try {
      const { data, error } = await supabase.functions.invoke("swap-meal", {
        body: {
          plan_day_id: swapDayContext.id,
          household_id: household.id,
          environment: billingEnvironment,
          action: "confirm",
          selected_meal: meal,
          local_date: getLocalDateString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
      if (error) throw error;
      if (data?.meal) {
        setDays((prev) =>
          prev.map((d) =>
            d.id === swapDayContext.id
              ? withPerServingNutrition({ ...d, meal_name: data.meal.meal_name, meal_description: data.meal.meal_description, cuisine_type: data.meal.cuisine_type || null, prep_time_minutes: data.meal.prep_time_minutes || null, calories: data.meal.calories, protein_g: data.meal.protein_g, carbs_g: data.meal.carbs_g, fat_g: data.meal.fat_g, fiber_g: data.meal.fiber_g || null, ingredients: data.meal.ingredients || null, instructions: data.meal.instructions || null }, householdSize)
              : d
          )
        );
        setDayFeedback((prev) => { const n = { ...prev }; delete n[swapDayContext.id]; return n; });
        applyLeftoverUpdates(data.leftover_updates);
        toast({ title: "Meal swapped!", description: [`Now serving: ${data.meal.meal_name}. Grocery list updated.`, ...(data.notices ?? [])].join(" ") });
        setSwapDialogOpen(false);
        setSwapSuggestions([]);
        setSwapDayContext(null);
        setCustomPreviewMeal(null);
      }
    } catch (err: any) {
      if (await isBillingRequiredError(err)) {
        setTrialPickerOpen(true);
        return;
      }
      toast({ variant: "destructive", title: "Swap failed", description: err.message });
    } finally {
      setConfirmingSwap(false);
    }
  };

  const previewCustomMeal = async (name: string, desc: string) => {
    if (!household || !swapDayContext || requireTrialForSwap()) return;
    setPreviewingCustom(true);
    try {
      const { data, error } = await supabase.functions.invoke("swap-meal", {
        body: {
          plan_day_id: swapDayContext.id,
          household_id: household.id,
          environment: billingEnvironment,
          action: "preview",
          selected_meal: { meal_name: name, meal_description: desc },
        },
      });
      if (error) throw error;
      if (data?.meal) {
        setCustomPreviewMeal(data.meal);
      } else {
        throw new Error("No preview returned");
      }
    } catch (err: any) {
      if (await isBillingRequiredError(err)) {
        setTrialPickerOpen(true);
        return;
      }
      toast({ variant: "destructive", title: "Preview failed", description: err.message });
    } finally {
      setPreviewingCustom(false);
    }
  };

  const saveEdit = async (day: PlanDay, name: string, desc: string) => {
    const trimmedName = name.trim().slice(0, 200);
    const trimmedDesc = desc.trim().slice(0, 500);
    if (!trimmedName) {
      toast({ variant: "destructive", title: "Meal name required" });
      return;
    }
    const { error } = await supabase
      .from("plan_days")
      .update({ meal_name: trimmedName, meal_description: trimmedDesc || null })
      .eq("id", day.id);
    if (!error) {
      setDays((prev) => prev.map((d) => d.id === day.id ? { ...d, meal_name: trimmedName, meal_description: trimmedDesc || null } : d));
      setDayFeedback((prev) => { const n = { ...prev }; delete n[day.id]; return n; });
      toast({ title: "Meal updated!" });
    } else {
      toast({ variant: "destructive", title: "Save failed", description: error.message });
    }
  };

  const cycleMealMode = async (day: PlanDay) => {
    const modes: MealMode[] = ["cook", "leftovers", "takeout", "dine_out", "emergency"];
    const nextIdx = (modes.indexOf(day.meal_mode) + 1) % modes.length;
    const newMode = modes[nextIdx];
    const { error } = await supabase.from("plan_days").update({ meal_mode: newMode }).eq("id", day.id);
    if (!error) {
      setDays((prev) => prev.map((d) => (d.id === day.id ? { ...d, meal_mode: newMode } : d)));
    }
  };

  const handleDragStart = (dayId: string) => {
    setDraggedDayId(dayId);
  };

  const handleDragOver = (e: React.DragEvent, dayId: string) => {
    e.preventDefault();
    if (draggedDayId && draggedDayId !== dayId) setDragOverDayId(dayId);
  };

  const handleDragLeave = () => setDragOverDayId(null);

  const handleDrop = async (targetDayId: string) => {
    setDragOverDayId(null);
    if (!draggedDayId || draggedDayId === targetDayId) { setDraggedDayId(null); return; }
    const source = days.find((d) => d.id === draggedDayId);
    const target = days.find((d) => d.id === targetDayId);
    if (!source || !target) { setDraggedDayId(null); return; }

    const mealFields = ["meal_name", "meal_description", "meal_mode", "cuisine_type", "prep_time_minutes", "calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "notes", "takeout_budget"] as const;
    const sourceData: any = {};
    const targetData: any = {};
    mealFields.forEach((f) => { sourceData[f] = (source as any)[f]; targetData[f] = (target as any)[f]; });

    setDays((prev) => prev.map((d) => {
      if (d.id === draggedDayId) return { ...d, ...targetData };
      if (d.id === targetDayId) return { ...d, ...sourceData };
      return d;
    }));

    const [r1, r2] = await Promise.all([
      supabase.from("plan_days").update(targetData).eq("id", draggedDayId),
      supabase.from("plan_days").update(sourceData).eq("id", targetDayId),
    ]);

    if (r1.error || r2.error) {
      toast({ variant: "destructive", title: "Swap failed", description: "Could not save the reorder." });
      setDays((prev) => prev.map((d) => {
        if (d.id === draggedDayId) return { ...d, ...sourceData };
        if (d.id === targetDayId) return { ...d, ...targetData };
        return d;
      }));
    } else {
      setDayFeedback((prev) => { const n = { ...prev }; delete n[draggedDayId!]; delete n[targetDayId]; return n; });
      toast({ title: "Meals swapped!", description: `${DAYS[source.day_of_week]} ↔ ${DAYS[target.day_of_week]}` });
    }
    setDraggedDayId(null);
  };

  const handleDragEnd = () => { setDraggedDayId(null); setDragOverDayId(null); };

  const generateOneTapPlan = (planCase: OneTapPlanCase) => {
    const { setupData } = buildFastFirstPlanSetup({
      todayDow: planCase === "upcoming_week" ? 0 : actualTodayDow,
      takeoutFrequency: preferences?.preferred_takeout_frequency ?? 0,
      savedMealNames: savedMealsList.map((meal) => meal.meal_name),
    });
    void generatePlan(setupData, false, planCase);
  };

  if (loading || hhLoading) {
    return <PlannerSkeleton />;
  }

  const planIsCurrentWeek = plan ? isPlanCurrentWeek(plan.week_start) : false;
  const planIsFutureWeek = plan ? isPlanFutureWeek(plan.week_start) : false;
  const oneTapCase = getOneTapPlanCase({
    todayDow: actualTodayDow,
    hasCurrentWeekPlan: planIsCurrentWeek,
    hasNextWeekPlan,
    hasAnyPriorPlan,
  });
  const showOneTapCard = oneTapCase && (oneTapCase === "upcoming_week" || needsNewPlan)
    && !adjustingOneTap && !showReplanSetup;

  // Before 6 PM the plan leads and the check-in sits below it; in the evening the check-in leads.
  const checkInFirst = isCheckInFirst(new Date(), !!generationMessage);
  const checkInBlock = plan && household && planIsCurrentWeek ? (
    <>
          <div className="mb-4">
            <TonightsEasiestWin
              householdId={household.id}
              todayDow={todayDow}
              todayDay={days.find((d) => d.day_of_week === todayDow) || null}
              yesterdayDay={days.find((d) => d.day_of_week === (todayDow + 6) % 7) || null}
              checkedIn={(() => {
                const td = days.find((d) => d.day_of_week === todayDow);
                return td ? checkedInDays.has(td.id) : false;
              })()}
              onLogRequest={() => {
                const el = document.getElementById("tonight-checkin");
                el?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            />
          </div>

          <div className="mb-4" id="tonight-checkin">
            <DailyDinnerCard
              todayDay={days.find((d) => d.day_of_week === todayDow) || null}
              yesterdayDay={todayDow > 0 ? days.find((d) => d.day_of_week === todayDow - 1) || null : null}
              days={days}
              weekStart={plan.week_start}
              planId={plan.id}
              householdId={household.id}
              checkedIn={(() => {
                const td = days.find((d) => d.day_of_week === todayDow);
                return td ? checkedInDays.has(td.id) : false;
              })()}
              yesterdayCheckedIn={(() => {
                if (todayDow === 0) return true;
                const yd = days.find((d) => d.day_of_week === todayDow - 1);
                return yd ? checkedInDays.has(yd.id) : true;
              })()}
              checkedInDays={checkedInDays}
              dayFeedback={dayFeedback}
              onCheckedIn={markLogged}
              onFeedback={submitFeedback}
              onDaysUpdated={(nextDays) => setDays(nextDays)}
              onCarriedMealsChanged={() => void loadCarriedMeals()}
              onLeftoversOrphaned={(dayIds) => void replaceOrphanedLeftovers(dayIds)}
            />
          </div>
    </>
  ) : null;
  const thisWeekStart = getMondayForDate(getLocalDateString());
  const nextWeekStart = addDaysToDateString(thisWeekStart, 7);
  const showWeekSwitch = hasThisWeekPlan && hasNextWeekPlan && !!plan;

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto overflow-x-hidden w-full">
        {/* Header */}
        <PageHeader
          icon={CalendarDays}
          title={household?.name ? `${toPossessive(household.name)} week` : "Your week"}
          subtitle={plan ? formatWeekRange(plan.week_start) : "No plan yet"}
          action={
            plan ? (
              <Button onClick={() => setShowReplanSetup((prev) => !prev)} disabled={generating} variant="outline" className="gap-2 rounded-xl">
                <RefreshCw className="w-4 h-4" />
                {showReplanSetup ? "Close setup" : planIsFutureWeek ? "Adjust this plan" : "Adjust this week"}
              </Button>
            ) : undefined
          }
        />

        {showWeekSwitch && plan && (
          <div className="mb-4 flex gap-1 rounded-xl border border-border/60 bg-card/80 p-1" role="group" aria-label="Choose a week">
            {([["this", thisWeekStart], ["next", nextWeekStart]] as const).map(([kind, start]) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant={plan.week_start === start ? "default" : "ghost"}
                aria-pressed={plan.week_start === start}
                className="h-9 flex-1 rounded-lg px-2 text-xs sm:text-sm"
                onClick={() => { if (plan.week_start !== start) { setGenerationMessage(""); void loadPlan(start); } }}
              >
                {weekSwitchLabel(kind, start)}
              </Button>
            ))}
          </div>
        )}

        {!billing.gift && billing.subscription?.status === "trialing" && billing.trialDaysLeft > 0 && (
          <p className="mb-4 text-sm text-muted-foreground">
            {billing.trialDaysLeft} days left in your free trial
          </p>
        )}

        {billing.access.showPastDueBanner && (
          <Card className="mb-4 border-destructive/30 bg-destructive/5">
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-foreground">Your latest payment failed. Fix it within seven days to keep planning.</p>
              <ManageBillingButton label="Fix payment" size="sm" variant="outline" className="shrink-0" />
            </CardContent>
          </Card>
        )}

        {weekRecap && (
          <WeekRecapCard recap={weekRecap.recap} nextWeekReady={weekRecap.nextWeekReady}
            generating={generating} onDismiss={dismissRecap}
            onPlan={() => generateOneTapPlan("upcoming_week")}
            onView={() => { if (recapWeekStart) void loadPlan(addDaysToDateString(recapWeekStart, 7)); }} />
        )}

        {showOneTapCard && oneTapCase && !(weekRecap && actualTodayDow === 6) && (
          <NextWeekOneTapCard
            planCase={oneTapCase}
            todayDow={actualTodayDow}
            generating={generating}
            onPlan={() => generateOneTapPlan(oneTapCase)}
            onAdjust={() => {
              setAdjustingOneTap(oneTapCase);
              if (oneTapCase === "upcoming_week") {
                setShowReplanSetup(true);
              } else {
                triggerSmartWeekDetection();
              }
            }}
          />
        )}

        {/* Meal search — find any recipe and add it to a chosen day */}
        {plan && household && days.length > 0 && (
          <MealSearch
            days={days}
            householdId={household.id}
            todayDow={todayDow}
            onAdded={(dayId, meal, leftoverUpdates) => {
              applyLeftoverUpdates(leftoverUpdates as any[]);
              setDays((prev) =>
                prev.map((d) =>
                  d.id === dayId
                    ? withPerServingNutrition({ ...d, meal_name: meal.meal_name, meal_description: meal.meal_description ?? null, cuisine_type: meal.cuisine_type || null, prep_time_minutes: meal.prep_time_minutes || null, calories: meal.calories ?? null, protein_g: meal.protein_g ?? null, carbs_g: meal.carbs_g ?? null, fat_g: meal.fat_g ?? null, fiber_g: meal.fiber_g ?? null, ingredients: meal.ingredients || null, instructions: meal.instructions || null }, householdSize)
                    : d
                )
              );
              setDayFeedback((prev) => { const n = { ...prev }; delete n[dayId]; return n; });
            }}
            billingBlocked={!billing.loading && !billing.error && !billing.access.allowed}
            environment={billingEnvironment}
            onRequireBilling={() => setTrialPickerOpen(true)}
          />
        )}




        {/* Generating plan spinner (shown at top during replan) */}
        {generating && plan && (
          <div className="mb-4">
            <Card className="border-primary/20 bg-primary/[0.03]">
              <CardContent className="py-6 flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                <p className="text-sm font-medium text-foreground">Creating your plan…</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Generation confirmation message */}
        {generationMessage && !generating && (
          <div className="mb-4">
            <Card className="border-primary/20 bg-primary/[0.03]">
              <CardContent className="py-3 px-5">
                <p className="text-sm font-medium text-foreground">{generationMessage}</p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Fallback notice if automatic first plan failed after onboarding */}
        {firstPlanFallbackNotice && !plan && (
          <div className="mb-4">
            <Card className="border-border bg-muted/40">
              <CardContent className="py-3 px-5">
                <p className="text-sm font-medium text-foreground">
                  We could not build your first plan automatically. Pick your preferences below to generate it.
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Smart mid-week plan type chooser */}
        {needsNewPlan && !plan && showPlanTypeChooser && !selectedPlanType && (
          <div className="mb-6">
            <PlanTypeChooser
              remainingDays={remainingDaysInWeek}
              todayDow={todayDow}
              onChooseFullWeek={handleChooseFullWeek}
              onChoosePartialWeek={handleChoosePartialWeek}
              recommended={(preferences as any)?.plan_preference as "full_week" | "partial_week" | null}
            />
          </div>
        )}

        {/* Weekly plan setup (shown after plan type selection or for Mon-Wed auto) */}
        {((needsNewPlan && !plan && selectedPlanType) || showReplanSetup) ? (
          <div className="mb-6">
    <WeeklyPlanSetup
              onGenerate={(data) => { setShowReplanSetup(false); generatePlan(data, showReplanSetup && adjustingOneTap !== "upcoming_week"); }}
              generating={generating}
              householdName={household?.name}
              savedMeals={savedMealsList}
              planningDays={showReplanSetup ? undefined : planningDays}
              planLabel={showReplanSetup ? undefined : planLabel}
              defaultTakeoutCount={preferences?.preferred_takeout_frequency ?? 0}
              existingWeek={showReplanSetup && plan && planIsCurrentWeek
                ? { loggedCount: days.filter((d) => checkedInDays.has(d.id)).length, canReplaceRest: actualTodayDow < 6 }
                : undefined}
            />
          </div>
        ) : null}

        {/* Future-week banner when the loaded plan starts next week */}
        {plan && planIsFutureWeek && (
          <div className="mb-4">
            <Card className="border-primary/20 bg-primary/[0.03]">
              <CardContent className="py-4 px-5 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-4 h-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Your plan starts {formatStartDay(plan.week_start)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Tonight's dinner and evening check-ins will appear here once your week ({formatWeekRange(plan.week_start)}) begins.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {checkInFirst && checkInBlock}

        {/* Carried to next week list */}
        {carriedMeals.length > 0 && (
          <div className="mb-4">
            <Card className="border-border/60 bg-card/80">
              <CardContent className="py-3.5 px-5">
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  Carried to next week
                </p>
                <p className="text-sm text-foreground">
                  {carriedMeals.map((m) => m.meal_name).join(", ")}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Next week's plan will use {carriedMeals.length === 1 ? "this meal" : "these meals"} first.
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Home Screen setup card (one-time, post-confirmation) */}
        {plan && <HomeScreenSetupCard />}

        {/* Inline notifications nudge (one-time) */}
        {plan && (
          <div className="mb-4">
            <NotificationsNudge />
          </div>
        )}

        {/* 2. Weekly Dinner Progress */}
        {plan && days.length > 0 && (
          <div className="mb-4">
            <WeeklyDinnerProgress days={days} checkedInDays={checkedInDays} isCurrentWeek={planIsCurrentWeek} onRetroCheckin={(day) => {
              setRetroCheckinDay(day);
            }} />
          </div>
        )}

        {/* 2b. Momentum — level, streak, next unlock */}
        {plan && household && (
          <div className="mb-4">
            <MomentumCard
              householdId={household.id}
              weekLogged={days.filter((d) => checkedInDays.has(d.id)).length}
              weekTotal={Math.max(days.length, 7)}
              weekLoggedDows={days.filter((d) => checkedInDays.has(d.id)).map((d) => d.day_of_week)}
              refreshKey={checkedInDays.size}
              onViewRecap={() => navigate("/history")}
            />
          </div>
        )}


        {/* Empty state — no plan, no chooser shown (shouldn't normally happen) */}
        {!plan && !needsNewPlan && (
          <Card className="py-16 text-center glass-card border-border/40 rounded-2xl">
            <CardContent>
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-sky/15 to-primary/10 mb-4">
                <ChefHat className="w-7 h-7 text-primary" />
              </div>
              <h2 className="text-xl font-serif font-semibold mb-2">No plan yet</h2>
              <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                Click "Generate Plan" to create your personalized weekly meal plan based on your household preferences.
              </p>
              <Button onClick={() => generatePlan()} disabled={generating} className="gap-2">
                <ArrowRight className="w-4 h-4" /> Generate your first plan
              </Button>
            </CardContent>
          </Card>
        )}

        {/* 3. Day cards (weekly plan) */}
        {days.length > 0 && (
          <div className="space-y-3">
            <SwipeCoachMark show={days.length > 0} />
            {[...days].sort((a, b) => {
              if (!planIsCurrentWeek) return a.day_of_week - b.day_of_week;
              const ra = (a.day_of_week - todayDow + 7) % 7;
              const rb = (b.day_of_week - todayDow + 7) % 7;
              return ra - rb;
            }).map((day, i) => (
              <DayCard
                key={day.id}
                day={day}
                index={i}
                feedback={dayFeedback[day.id]}
                isSwapping={swappingDay === day.id}
                isDragged={draggedDayId === day.id}
                isDragOver={dragOverDayId === day.id}
                isToday={planIsCurrentWeek && day.day_of_week === todayDow}
                householdId={household?.id}
                householdSize={householdSize}
                checkedIn={checkedInDays.has(day.id)}
                isSavedMeal={!!day.meal_name && savedMealNames.has(day.meal_name.toLowerCase())}
                isFirst={i === 0}
                onSwapMeal={swapMeal}
                onCycleMealMode={cycleMealMode}
                onSubmitFeedback={submitFeedback}
                onSaveEdit={saveEdit}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
                onCheckedIn={markLogged}
                onMobileDragStart={() => setReorderSheetOpen(true)}
              />
            ))}
          </div>
        )}

        {!checkInFirst && checkInBlock && <div className="mt-4">{checkInBlock}</div>}

        {/* 4. Reality Score & Insights */}
        {plan && (
          <RealityScore
            plan={plan}
            days={days}
            cookingTimeTolerance={preferences?.cooking_time_tolerance}
            healthGoal={preferences?.health_goal}
            numChildren={household?.num_children ?? 0}
          />
        )}

        {household && <WhatWeLearnedCard householdId={household.id} planId={plan?.id} />}

        {household && <WeeklyInsights householdId={household.id} />}

        {/* Last Week Recap */}
        {plan && household && (
          <div className="mt-6">
            <TimeSavedRecap
              plan={plan}
              days={days}
              householdId={household.id}
              householdName={household.name}
              refreshKey={checkedInDays.size}
              onGeneratePlan={() => generatePlan()}
              onViewDetails={() => navigate("/history")}
              generating={generating}
            />
          </div>
        )}
      </div>

      <MobileReorderSheet
        open={reorderSheetOpen}
        onOpenChange={setReorderSheetOpen}
        days={days}
        onReorder={async (sourceId, targetId) => {
          const source = days.find(d => d.id === sourceId);
          const target = days.find(d => d.id === targetId);
          if (!source || !target) return;
          const mealFields = ["meal_name", "meal_description", "meal_mode", "cuisine_type", "prep_time_minutes", "calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "notes", "takeout_budget"] as const;
          const sourceData: any = {};
          const targetData: any = {};
          mealFields.forEach(f => { sourceData[f] = (source as any)[f]; targetData[f] = (target as any)[f]; });
          setDays(prev => prev.map(d => {
            if (d.id === sourceId) return { ...d, ...targetData };
            if (d.id === targetId) return { ...d, ...sourceData };
            return d;
          }));
          const [r1, r2] = await Promise.all([
            supabase.from("plan_days").update(targetData).eq("id", sourceId),
            supabase.from("plan_days").update(sourceData).eq("id", targetId),
          ]);
          if (r1.error || r2.error) {
            toast({ variant: "destructive", title: "Reorder failed" });
            await loadPlan();
          } else {
            setDayFeedback(prev => { const n = { ...prev }; delete n[sourceId]; delete n[targetId]; return n; });
            toast({ title: "Meals swapped!", description: `${DAYS[source.day_of_week]} ↔ ${DAYS[target.day_of_week]}` });
          }
        }}
      />

      <SwapMealDialog
        open={swapDialogOpen}
        onOpenChange={(o) => { setSwapDialogOpen(o); if (!o) { setSwapSuggestions([]); setSwapDayContext(null); setCustomPreviewMeal(null); } }}
        suggestions={swapSuggestions}
        dayName={swapDayContext ? DAYS[swapDayContext.day_of_week] : ""}
        currentMealName={swapDayContext?.meal_name || undefined}
        onSelect={confirmSwapMeal}
        onCustomPreview={previewCustomMeal}
        customPreviewMeal={customPreviewMeal}
        onClearCustomPreview={() => setCustomPreviewMeal(null)}
        previewingCustom={previewingCustom}
        onRegenerate={async () => {
          if (!household || !swapDayContext || requireTrialForSwap()) return;
          setRegeneratingSwap(true);
          try {
            const { data, error } = await supabase.functions.invoke("swap-meal", {
              body: { plan_day_id: swapDayContext.id, household_id: household.id, environment: billingEnvironment },
            });
            if (error) throw error;
            if (data?.suggestions?.length) setSwapSuggestions(data.suggestions);
          } catch (err: any) {
            if (await isBillingRequiredError(err)) {
              setTrialPickerOpen(true);
              return;
            }
            toast({ variant: "destructive", title: "Failed to load suggestions", description: err.message });
          } finally {
            setRegeneratingSwap(false);
          }
        }}
        confirming={confirmingSwap}
        regenerating={regeneratingSwap}
      />

      <AlertDialog open={showReplanConfirm} onOpenChange={setShowReplanConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace current plan?</AlertDialogTitle>
            <AlertDialogDescription>
              This will replace your existing meal plan for the week. Any feedback, check-ins, and swaps you've made will remain in your history, but the current plan will be overwritten with a new one.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current plan</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setShowReplanConfirm(false); setShowReplanSetup(true); }}>
              Yes, replan
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TrialPickerDialog open={trialPickerOpen} onOpenChange={setTrialPickerOpen} subscriptionStatus={billing.subscription?.status} giftEndsAt={billing.gift?.endsAt} />

      {household && (
        <RetroCheckInDialog
          open={!!retroCheckinDay}
          onOpenChange={(o) => { if (!o) setRetroCheckinDay(null); }}
          day={retroCheckinDay}
          householdId={household.id}
          weekStart={plan?.week_start}
          onCheckedIn={(dayId) => {
            markLogged(dayId);
            setRetroCheckinDay(null);
            toast({ title: `${DAYS[retroCheckinDay?.day_of_week ?? 0]} logged`, description: "Dinner check-in saved." });
          }}
        />
      )}
    </AppLayout>
  );
};

export default Planner;

import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { ChefHat, RefreshCw, ShoppingBag, Utensils, Ban, Flame, Check, Heart, BatteryLow } from "lucide-react";
import { DAYS, MODE_CONFIG, type PlanDay, type FeedbackType } from "./types";
import CheckInReward from "./CheckInReward";
import { deriveCheckInOutcome } from "@/lib/checkInOutcome";
import { addDaysToDateString } from "@/lib/weekDates";
import {
  canLogLastNight,
  computeStreak,
  streakLine,
  type CheckInRecord,
  type StreakResult,
} from "@/lib/gamification";
import {
  applyReshuffleToDays,
  computeReshuffle,
  formatTomorrowLine,
  revertReshuffleOnDays,
  type CheckInAction,
  type ReshufflePlan,
} from "@/lib/reshuffle";
import {
  CHECKIN_ACTION_LABELS,
  actionFromCheckIn,
  canRevertReshuffle,
  clearStoredReshuffle,
  followUpFromCheckIn,
  loadStoredReshuffle,
  saveStoredReshuffle,
} from "@/lib/checkInChange";

const CHECKIN_ACTIONS: {
  value: CheckInAction;
  label: string;
  icon: typeof ChefHat;
}[] = [
  { value: "cooked_it", label: "Cooked it", icon: ChefHat },
  { value: "leftovers", label: "Leftovers", icon: RefreshCw },
  { value: "ordered_in", label: "Ordered in", icon: ShoppingBag },
  { value: "ate_out", label: "Ate out", icon: Utensils },
  { value: "skipped", label: "Skipped", icon: Ban },
];

function actionToTags(action: CheckInAction): string[] {
  switch (action) {
    case "cooked_it": return ["cooked_it"];
    case "leftovers": return ["leftovers"];
    case "ordered_in": return ["ordered_in"];
    case "ate_out": return ["ate_out"];
    case "skipped": return ["skipped"];
  }
}

function actionToEffort(action: CheckInAction): string | null {
  return action === "cooked_it" ? "fine" : null;
}

function defaultChangeLine(action: CheckInAction, day: PlanDay): string {
  const name = day.meal_name || "Dinner";
  switch (action) {
    case "cooked_it":
      return `${name} logged. Your plan is updated.`;
    case "leftovers":
      return "Leftovers logged. Nothing wasted.";
    case "ordered_in":
      return "Ordered in logged. Your week stays on track.";
    case "ate_out":
      return "Ate out logged. Your week stays on track.";
    case "skipped":
      return "Skipped night logged. Tomorrow is ready when you are.";
  }
}

interface DailyDinnerCardProps {
  todayDay: PlanDay | null;
  yesterdayDay?: PlanDay | null;
  days: PlanDay[];
  weekStart: string;
  planId?: string;
  householdId: string;
  checkedIn: boolean;
  yesterdayCheckedIn?: boolean;
  checkedInDays: Set<string>;
  /** Ratings already saved for this week's days, so a rated dinner is not asked again. */
  dayFeedback?: Record<string, FeedbackType>;
  onCheckedIn: (dayId: string) => void;
  onFeedback: (day: PlanDay, feedback: FeedbackType) => void;
  onDaysUpdated: (nextDays: PlanDay[]) => void;
  onCarriedMealsChanged?: () => void;
  /** Leftover nights whose dinner was moved away and that now need a dinner of their own. */
  onLeftoversOrphaned?: (dayIds: string[]) => void;
}

const DailyDinnerCard = ({
  todayDay,
  yesterdayDay = null,
  days,
  weekStart,
  planId,
  householdId,
  checkedIn,
  yesterdayCheckedIn = true,
  checkedInDays,
  dayFeedback,
  onCheckedIn,
  onFeedback,
  onDaysUpdated,
  onCarriedMealsChanged,
  onLeftoversOrphaned,
}: DailyDinnerCardProps) => {
  const allowYesterday = Boolean(yesterdayDay && !yesterdayCheckedIn && canLogLastNight());
  const [loggingTarget, setLoggingTarget] = useState<"yesterday" | "today">(
    allowYesterday ? "yesterday" : "today",
  );
  const [selectedAction, setSelectedAction] = useState<CheckInAction | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [changeLine, setChangeLine] = useState("");
  const [tomorrowLine, setTomorrowLine] = useState<string | null>(null);
  const [loggedDay, setLoggedDay] = useState<PlanDay | null>(null);
  const [loggedAction, setLoggedAction] = useState<CheckInAction | null>(null);
  const [followUpApplied, setFollowUpApplied] = useState<"loved" | "too_hard" | null>(null);
  const [followUpSaving, setFollowUpSaving] = useState(false);
  const [changingDayId, setChangingDayId] = useState<string | null>(null);
  const [storedCheckIn, setStoredCheckIn] = useState<{
    dayId: string;
    tags: string[];
    outcome: string | null;
  } | null>(null);
  const [reshuffleState, setReshuffleState] = useState<{
    dayId: string;
    plan: ReshufflePlan;
    carriedMealId: string | null;
    undone: boolean;
  } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [records, setRecords] = useState<CheckInRecord[]>([]);
  const [reward, setReward] = useState<{
    streak: StreakResult;
    previousStreak: number;
    weekLoggedDows: number[];
  } | null>(null);
  const { toast } = useToast();

  // Keep target in sync if yesterday gets logged or noon passes.
  useEffect(() => {
    if (!allowYesterday && loggingTarget === "yesterday") {
      setLoggingTarget("today");
    }
  }, [allowYesterday, loggingTarget]);

  const defaultActiveDay = loggingTarget === "yesterday" && allowYesterday ? yesterdayDay : todayDay;
  const defaultCheckedIn = loggingTarget === "yesterday" && allowYesterday ? yesterdayCheckedIn : checkedIn;
  // While changing an answer, the five options reopen for that logged day.
  const changingDay = changingDayId ? days.find((d) => d.id === changingDayId) ?? null : null;
  const activeDay = changingDay ?? defaultActiveDay;
  const activeCheckedIn = changingDay ? false : defaultCheckedIn;

  // Load the saved answer for a logged day so it survives a reload.
  const loggedDayId = defaultCheckedIn ? defaultActiveDay?.id ?? null : null;
  useEffect(() => {
    if (!loggedDayId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("evening_checkins")
        .select("tags, outcome")
        .eq("plan_day_id", loggedDayId)
        .maybeSingle();
      if (cancelled) return;
      setStoredCheckIn(data ? { dayId: loggedDayId, tags: data.tags ?? [], outcome: data.outcome ?? null } : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [loggedDayId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("logged_dinners")
        .select("created_at, plan_date, outcome")
        .eq("household_id", householdId)
        .order("created_at", { ascending: false });
      if (!cancelled) setRecords((data as CheckInRecord[]) ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [householdId, checkedIn, yesterdayCheckedIn]);

  const streakState = useMemo(() => computeStreak(records), [records]);
  const streak = streakState.current;
  const streakMessage = streakLine(streakState);

  const persistFreezeState = async (nextStreak: StreakResult) => {
    await supabase
      .from("households")
      .update({
        streak_freezes_available: nextStreak.freezesAvailable,
        streak_freezes_used: nextStreak.freezesUsedTotal,
        streak_last_freeze_date: nextStreak.lastFreezeDate,
      })
      .eq("id", householdId);
  };

  /** Put the plan back as it was before a reshuffle. Returns the restored days, or null if it could not be undone. */
  const revertReshuffle = async (
    sourceDayId: string,
    rPlan: ReshufflePlan,
    carriedMealId: string | null,
  ): Promise<PlanDay[] | null> => {
    if (!canRevertReshuffle(days, rPlan)) return null;
    const restoreResults = await Promise.all(
      rPlan.updates.map((u) =>
        supabase
          .from("plan_days")
          .update({
            meal_mode: u.before.meal_mode,
            meal_name: u.before.meal_name,
            meal_description: u.before.meal_description,
            cuisine_type: u.before.cuisine_type,
            prep_time_minutes: u.before.prep_time_minutes,
            calories: u.before.calories,
            protein_g: u.before.protein_g,
            carbs_g: u.before.carbs_g,
            fat_g: u.before.fat_g,
            fiber_g: u.before.fiber_g,
            ingredients: u.before.ingredients as any,
            instructions: u.before.instructions,
            notes: u.before.notes,
          })
          .eq("id", u.dayId),
      ),
    );
    if (restoreResults.some((r) => r.error)) return null;

    if (carriedMealId) {
      await supabase.from("carried_meals").delete().eq("id", carriedMealId);
    }
    clearStoredReshuffle(sourceDayId);
    const revertedDays = revertReshuffleOnDays(days, rPlan);
    onDaysUpdated(revertedDays);
    onCarriedMealsChanged?.();
    return revertedDays;
  };

  const submitCheckIn = async (action: CheckInAction) => {
    if (!activeDay) return;
    setSelectedAction(action);
    setSaving(true);
    const isChange = checkedInDays.has(activeDay.id);
    // A reshuffle caused by the earlier answer for this dinner, if one is still on record.
    const priorReshuffle =
      reshuffleState && !reshuffleState.undone && reshuffleState.dayId === activeDay.id
        ? { plan: reshuffleState.plan, carriedMealId: reshuffleState.carriedMealId }
        : loadStoredReshuffle(activeDay.id);

    const tags = actionToTags(action);
    const effort = actionToEffort(action);
    const outcome = deriveCheckInOutcome(tags, effort);
    const planDate = addDaysToDateString(weekStart, activeDay.day_of_week);

    const { error: ciErr } = await supabase.from("evening_checkins").upsert(
      {
        plan_day_id: activeDay.id,
        household_id: householdId,
        tags,
        effort_level: effort,
        outcome,
        plan_date: planDate,
      },
      { onConflict: "plan_day_id" },
    );

    if (ciErr) {
      toast({ variant: "destructive", title: "Check-in failed", description: ciErr.message });
      setSaving(false);
      setSelectedAction(null);
      return;
    }

    // Automatic reshuffle if a planned cook night was not cooked.
    let updatedDays = days;
    let appliedReshuffle: { dayId: string; plan: ReshufflePlan; carriedMealId: string | null; undone: boolean } | null = null;
    let undidReshuffle = false;
    if (priorReshuffle) {
      if (action === "cooked_it") {
        // The dinner was cooked after all: move the meals back where they were.
        const reverted = await revertReshuffle(activeDay.id, priorReshuffle.plan, priorReshuffle.carriedMealId);
        if (reverted) {
          updatedDays = reverted;
          undidReshuffle = true;
        }
      } else {
        // The meal has already been moved once; keep that move and its Undo.
        appliedReshuffle = { dayId: activeDay.id, ...priorReshuffle, undone: false };
      }
    }
    // Past days and logged dinners are never changed by a move.
    const protectedDays = days
      .filter((d) => d.day_of_week < activeDay.day_of_week || checkedInDays.has(d.id))
      .map((d) => d.day_of_week);
    const reshuffle = priorReshuffle ? null : computeReshuffle(days, activeDay.id, action, protectedDays);
    if (reshuffle) {
      const updateResults = await Promise.all(
        reshuffle.updates.map((u) =>
          supabase
            .from("plan_days")
            .update({
              meal_mode: u.after.meal_mode,
              meal_name: u.after.meal_name,
              meal_description: u.after.meal_description,
              cuisine_type: u.after.cuisine_type,
              prep_time_minutes: u.after.prep_time_minutes,
              calories: u.after.calories,
              protein_g: u.after.protein_g,
              carbs_g: u.after.carbs_g,
              fat_g: u.after.fat_g,
              fiber_g: u.after.fiber_g,
              ingredients: u.after.ingredients as any,
              instructions: u.after.instructions,
              notes: u.after.notes,
            })
            .eq("id", u.dayId),
        ),
      );

      const anyFailed = updateResults.some((r) => r.error);
      if (!anyFailed) {
        let carriedMealId: string | null = null;
        const { data: carriedRow } = await supabase
          .from("carried_meals")
          .insert({
            household_id: householdId,
            source_plan_id: planId ?? null,
            meal_name: reshuffle.carriedMeal.meal_name,
            meal_description: reshuffle.carriedMeal.meal_description,
            cuisine_type: reshuffle.carriedMeal.cuisine_type,
            prep_time_minutes: reshuffle.carriedMeal.prep_time_minutes,
            calories: reshuffle.carriedMeal.calories,
            protein_g: reshuffle.carriedMeal.protein_g,
            carbs_g: reshuffle.carriedMeal.carbs_g,
            fat_g: reshuffle.carriedMeal.fat_g,
            fiber_g: reshuffle.carriedMeal.fiber_g,
            ingredients: reshuffle.carriedMeal.ingredients as any,
            instructions: reshuffle.carriedMeal.instructions,
            notes: reshuffle.carriedMeal.notes,
          })
          .select("id")
          .single();
        carriedMealId = carriedRow?.id ?? null;

        updatedDays = applyReshuffleToDays(days, reshuffle);
        onDaysUpdated(updatedDays);
        onCarriedMealsChanged?.();
        appliedReshuffle = { dayId: activeDay.id, plan: reshuffle, carriedMealId, undone: false };
        saveStoredReshuffle(activeDay.id, { plan: reshuffle, carriedMealId });
        if (reshuffle.orphanedLeftoverDayIds?.length) onLeftoversOrphaned?.(reshuffle.orphanedLeftoverDayIds);
      }
    }

    const optimistic: CheckInRecord[] = [
      { created_at: new Date().toISOString(), plan_date: planDate, outcome },
      ...records.filter((r) => r.plan_date !== planDate),
    ];
    const nextStreak = computeStreak(optimistic);
    void persistFreezeState(nextStreak);

    const nextCheckedIds = new Set([...checkedInDays, activeDay.id]);
    const weekLoggedDows = updatedDays
      .filter((d) => nextCheckedIds.has(d.id))
      .map((d) => d.day_of_week);

    setRecords(optimistic);
    setReward({
      streak: nextStreak,
      previousStreak: streakState.current,
      weekLoggedDows,
    });
    setReshuffleState(appliedReshuffle);
    const savedDay = updatedDays.find((d) => d.id === activeDay.id) ?? activeDay;
    setLoggedDay(savedDay);
    setLoggedAction(action);
    setFollowUpApplied(null);
    setStoredCheckIn({ dayId: activeDay.id, tags, outcome });
    setChangingDayId(null);
    setChangeLine(
      undidReshuffle
        ? "Changed to cooked it. Your plan is back as it was."
        : appliedReshuffle
          ? appliedReshuffle.plan.summary
          : isChange
            ? `Changed to ${CHECKIN_ACTION_LABELS[action].toLowerCase()}.`
            : defaultChangeLine(action, savedDay),
    );
    setTomorrowLine(formatTomorrowLine(updatedDays, activeDay.day_of_week));
    setDone(true);
    setSaving(false);
    onCheckedIn(activeDay.id);
  };

  const handleCookFollowUp = async (choice: "loved" | "too_hard") => {
    const target = loggedDay ?? defaultActiveDay;
    if (!target) return;
    setFollowUpSaving(true);
    const tags = choice === "loved" ? ["cooked_it", "everyone_liked"] : ["cooked_it", "too_much_work"];
    const effort = choice === "loved" ? "easy" : "too_much";
    const outcome = deriveCheckInOutcome(tags, effort);

    await supabase
      .from("evening_checkins")
      .update({ tags, effort_level: effort, outcome })
      .eq("plan_day_id", target.id);

    onFeedback(target, choice);
    setFollowUpApplied(choice);
    setStoredCheckIn({ dayId: target.id, tags, outcome });
    setChangeLine(
      choice === "loved"
        ? "Saved to your favourites; it will come back."
        : "Got it. Next week's weeknight meals stay quicker.",
    );
    setFollowUpSaving(false);
  };

  const handleUndoReshuffle = async () => {
    if (!reshuffleState || reshuffleState.undone) return;
    setUndoing(true);
    const revertedDays = await revertReshuffle(
      reshuffleState.dayId,
      reshuffleState.plan,
      reshuffleState.carriedMealId,
    );
    if (!revertedDays) {
      toast({ variant: "destructive", title: "Could not undo reshuffle" });
      setUndoing(false);
      return;
    }
    setReshuffleState({ ...reshuffleState, undone: true });
    setChangeLine("Reshuffle undone. Your plan is back as it was.");
    if (loggedDay) {
      setTomorrowLine(formatTomorrowLine(revertedDays, loggedDay.day_of_week));
    }
    setUndoing(false);
  };

  // Reward state stays visible after logging so Undo or follow-ups are always reachable.
  if (done && reward && !changingDay) {
    return (
      <CheckInReward
        streak={reward.streak}
        previousStreak={reward.previousStreak}
        changeLine={changeLine}
        tomorrowLine={tomorrowLine}
        weekLoggedDows={reward.weekLoggedDows}
        weekLogged={reward.weekLoggedDows.length}
        weekTotal={Math.max(days.length, 7)}
        showCookFollowUps={loggedAction === "cooked_it"}
        followUpApplied={followUpApplied}
        followUpSaving={followUpSaving}
        onFollowUp={handleCookFollowUp}
        canUndoReshuffle={Boolean(reshuffleState && !reshuffleState.undone)}
        undoingReshuffle={undoing}
        onUndoReshuffle={handleUndoReshuffle}
        answerLabel={loggedAction ? CHECKIN_ACTION_LABELS[loggedAction] : null}
        onChangeAnswer={loggedDay ? () => setChangingDayId(loggedDay.id) : undefined}
      />
    );
  }

  // Already checked in: show the answer given, with a way to change it.
  if (activeCheckedIn && activeDay) {
    const saved = storedCheckIn?.dayId === activeDay.id ? storedCheckIn : null;
    const savedAction = saved ? actionFromCheckIn(saved.tags, saved.outcome) : null;
    const savedFollowUp = followUpApplied ?? (saved ? followUpFromCheckIn(saved.tags) : null);
    const alreadyRated = Boolean(dayFeedback?.[activeDay.id]);
    const showFollowUps = savedAction === "cooked_it" && !savedFollowUp && !alreadyRated;
    return (
      <Card className="bg-primary/[0.03] border-primary/10">
        <CardContent className="p-5 sm:p-6">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            {loggingTarget === "yesterday" && allowYesterday ? `Last night (${DAYS[activeDay.day_of_week]})` : "Tonight's dinner"}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
            <h2 className="text-lg sm:text-xl font-serif font-semibold text-foreground">
              {activeDay.meal_name}
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-primary font-medium">
              <Check className="w-3.5 h-3.5" />
              {savedAction ? CHECKIN_ACTION_LABELS[savedAction] : "Logged"}
            </span>
            <button
              type="button"
              onClick={() => setChangingDayId(activeDay.id)}
              className="text-xs font-medium text-primary hover:underline underline-offset-2"
            >
              Change
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            {savedFollowUp === "loved"
              ? "Loved it. Saved to your favourites."
              : savedFollowUp === "too_hard"
                ? "Too much work. Noted for next week."
                : "Dinner logged. Your week is on track."}
          </p>
          {showFollowUps && (
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="text-xs text-muted-foreground mr-1">Optional:</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={followUpSaving}
                onClick={() => void handleCookFollowUp("loved")}
                className="rounded-xl gap-1.5 text-xs h-9"
              >
                <Heart className="w-3.5 h-3.5" />
                Loved it
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={followUpSaving}
                onClick={() => void handleCookFollowUp("too_hard")}
                className="rounded-xl gap-1.5 text-xs h-9"
              >
                <BatteryLow className="w-3.5 h-3.5" />
                Too much work
              </Button>
            </div>
          )}
          {streak > 0 && (
            <div className="flex items-center gap-1.5 mt-3">
              <Flame className={`w-3.5 h-3.5 ${streak >= 3 ? "text-primary" : "text-muted-foreground"}`} />
              <span className="text-xs font-medium text-foreground">{streakMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!activeDay || !activeDay.meal_name) {
    return (
      <Card className="border-dashed border-border/60 bg-card/50">
        <CardContent className="p-5 sm:p-6">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            Tonight's dinner
          </p>
          <h2 className="text-xl font-serif font-semibold text-foreground/70 mb-1">
            Tonight is open
          </h2>
          <p className="text-sm text-muted-foreground">
            No dinner planned for {DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1]}.
          </p>
        </CardContent>
      </Card>
    );
  }

  const subtextParts: string[] = [];
  if (activeDay.prep_time_minutes) subtextParts.push(`${activeDay.prep_time_minutes} min prep`);
  if (activeDay.cuisine_type) subtextParts.push(activeDay.cuisine_type);
  const mode = MODE_CONFIG[activeDay.meal_mode];
  if (activeDay.meal_mode !== "cook") subtextParts.push(mode.label);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card className="border-primary/10 shadow-sm">
        <CardContent className="p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-sm font-medium text-muted-foreground">
              {changingDay
                ? `Change your answer (${DAYS[activeDay.day_of_week]})`
                : loggingTarget === "yesterday" && allowYesterday
                  ? `Last night (${DAYS[activeDay.day_of_week]})`
                  : "Tonight's dinner"}
            </p>
            {changingDay && (
              <button
                type="button"
                onClick={() => setChangingDayId(null)}
                className="text-xs font-medium text-primary hover:underline underline-offset-2"
              >
                Cancel
              </button>
            )}
            {!changingDay && allowYesterday && todayDay && (
              <button
                type="button"
                onClick={() => setLoggingTarget(loggingTarget === "yesterday" ? "today" : "yesterday")}
                className="text-xs font-medium text-primary hover:underline underline-offset-2"
              >
                {loggingTarget === "yesterday" ? "Switch to tonight" : "Log last night"}
              </button>
            )}
          </div>

          <h2 className="text-xl sm:text-2xl font-serif font-semibold text-foreground mb-1">
            {activeDay.meal_name}
          </h2>

          {subtextParts.length > 0 && (
            <p className="text-sm text-muted-foreground mb-1">
              {subtextParts.join(" · ")}
            </p>
          )}

          <p className="text-xs text-muted-foreground mb-4">
            {changingDay
              ? "Pick what actually happened. Your streak stays the same."
              : loggingTarget === "yesterday" && allowYesterday
              ? "Still open until noon. Tap what actually happened."
              : "Every option counts the same. Tap what actually happened."}
          </p>

          {streak > 0 && (
            <div className="flex items-center gap-1.5 mb-4 px-3 py-2 rounded-lg bg-muted/40">
              <Flame className={`w-4 h-4 ${streak >= 3 ? "text-primary" : "text-muted-foreground"}`} />
              <span className="text-xs font-medium text-foreground">{streakMessage}</span>
            </div>
          )}

          {/* One-tap check-in options */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CHECKIN_ACTIONS.map((action) => {
              const isSelected = selectedAction === action.value;
              return (
                <Button
                  type="button"
                  variant="outline"
                  key={action.value}
                  onClick={() => void submitCheckIn(action.value)}
                  disabled={saving}
                  className={`
                    relative flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-3 rounded-xl text-xs sm:text-sm font-medium
                    transition-all duration-150 border min-w-0 h-auto min-h-11 whitespace-normal
                    ${isSelected && saving
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-primary/[0.04]"
                    }
                    disabled:opacity-50 disabled:pointer-events-none
                  `}
                >
                  <action.icon size={18} className="shrink-0" aria-hidden="true" />
                  <span>{action.label}</span>
                </Button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default DailyDinnerCard;

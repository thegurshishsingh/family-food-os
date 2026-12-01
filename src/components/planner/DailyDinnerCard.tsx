import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { motion } from "framer-motion";
import { Sparkles, Plus, ShoppingBag, Ban, Flame, ChefHat, Heart, BatteryLow, Check, RefreshCw } from "lucide-react";
import { DAYS, MODE_CONFIG, type PlanDay, type FeedbackType } from "./types";
import CheckInReward from "./CheckInReward";
import { deriveCheckInOutcome } from "@/lib/checkInOutcome";
import {
  computeStreak,
  streakLine,
  toDateKey,
  type CheckInRecord,
  type StreakResult,
} from "@/lib/gamification";


const COOK_ACTIONS = [
  { value: "cooked_it", label: "Cooked it", icon: ChefHat, sentiment: "positive" },
  { value: "ordered_instead", label: "Ordered instead", icon: ShoppingBag, sentiment: "neutral" },
  { value: "kids_loved", label: "Loved it", icon: Heart, sentiment: "positive" },
  { value: "too_much_work", label: "Too much work", icon: BatteryLow, sentiment: "neutral" },
] as const;

const TAKEOUT_ACTIONS = [
  { value: "ordered_suggested", label: "Ordered the suggestion", icon: Check, sentiment: "positive" },
  { value: "ordered_different", label: "Ordered something else", icon: RefreshCw, sentiment: "neutral" },
  { value: "takeout_loved", label: "Loved it", icon: Heart, sentiment: "positive" },
  { value: "takeout_skipped", label: "Skipped takeout", icon: Ban, sentiment: "neutral" },
] as const;

type QuickAction =
  | typeof COOK_ACTIONS[number]["value"]
  | typeof TAKEOUT_ACTIONS[number]["value"];

const isTakeoutMode = (day: PlanDay) =>
  day.meal_mode === "takeout" || day.meal_mode === "dine_out";

function generateSmartLine(action: QuickAction, day: PlanDay): string {
  const dayName = DAYS[day.day_of_week];
  const name = day.meal_name || "tonight's meal";
  switch (action) {
    case "cooked_it":
      return `Nice. "${name}" reinforced for future ${dayName}s.`;
    case "ordered_instead":
      return `Got it. ${dayName} dinners should stay quick.`;
    case "kids_loved":
      return `Glad you loved it. We'll lean into ${day.cuisine_type || "this style"} more.`;
    case "too_much_work":
      return `Noted. We'll keep ${dayName}s lighter next week.`;
    case "ordered_suggested":
      return `Great — "${name}" is a keeper for ${dayName}s.`;
    case "ordered_different":
      return `Got it. We'll learn what you actually crave on ${dayName}s.`;
    case "takeout_loved":
      return `Awesome. We'll lean into ${day.cuisine_type || "this"} for future takeout nights.`;
    case "takeout_skipped":
      return `Noted. We'll rethink ${dayName} takeout next week.`;
  }
}

function actionToFeedback(action: QuickAction): FeedbackType {
  switch (action) {
    case "cooked_it": return "okay";
    case "ordered_instead": return "okay";
    case "kids_loved": return "loved";
    case "too_much_work": return "too_hard";
    case "ordered_suggested": return "reorder_worthy";
    case "ordered_different": return "okay";
    case "takeout_loved": return "loved";
    case "takeout_skipped": return "okay";
  }
}

function actionToTags(action: QuickAction): string[] {
  switch (action) {
    case "cooked_it": return ["cooked_it"];
    case "ordered_instead": return ["ordered_out"];
    case "kids_loved": return ["everyone_liked"];
    case "too_much_work": return [];
    case "ordered_suggested": return ["ordered_out", "ordered_suggested"];
    case "ordered_different": return ["ordered_out", "ordered_different"];
    case "takeout_loved": return ["ordered_out", "everyone_liked"];
    case "takeout_skipped": return ["skipped"];
  }
}

function actionToEffort(action: QuickAction): string | null {
  switch (action) {
    case "cooked_it": return "fine";
    case "ordered_instead": return null;
    case "kids_loved": return "easy";
    case "too_much_work": return "too_much";
    case "ordered_suggested": return "easy";
    case "ordered_different": return "easy";
    case "takeout_loved": return "easy";
    case "takeout_skipped": return null;
  }
}

interface DailyDinnerCardProps {
  todayDay: PlanDay | null;
  householdId: string;
  checkedIn: boolean;
  onCheckedIn: (dayId: string) => void;
  onFeedback: (day: PlanDay, feedback: FeedbackType) => void;
  /** Household name, used on the shareable milestone card. */
  householdName?: string;
}

const DailyDinnerCard = ({
  todayDay,
  householdId,
  checkedIn,
  onCheckedIn,
  onFeedback,
  householdName,
}: DailyDinnerCardProps) => {
  const [selectedAction, setSelectedAction] = useState<QuickAction | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [smartLine, setSmartLine] = useState("");
  const [records, setRecords] = useState<CheckInRecord[]>([]);
  const [reward, setReward] = useState<{
    streak: StreakResult;
    previousStreak: number;
    total: number;
    weekLogged: number;
  } | null>(null);
  const [orderedDetail, setOrderedDetail] = useState("");
  const [showOrderedInput, setShowOrderedInput] = useState(false);
  const { toast } = useToast();

  const jsDay = new Date().getDay();
  const todayDow = jsDay === 0 ? 6 : jsDay - 1;
  const dayName = DAYS[todayDow];

  // Load raw check-ins — everything else is derived.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("evening_checkins")
        .select("created_at, outcome")
        .eq("household_id", householdId)
        .order("created_at", { ascending: false });
      if (!cancelled) setRecords((data as CheckInRecord[]) ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [householdId, checkedIn]);

  const streakState = useMemo(() => computeStreak(records), [records]);
  const streak = streakState.current;
  const streakMessage = streakLine(streakState);

  const countLoggedThisWeek = (list: CheckInRecord[]) => {
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    monday.setHours(0, 0, 0, 0);
    return new Set(
      list
        .filter((r) => new Date(r.created_at) >= monday)
        .map((r) => toDateKey(new Date(r.created_at))),
    ).size;
  };


  // Already checked in — show completed state (but never interrupt the
  // reward moment that's currently on screen).
  if (checkedIn && todayDay && !done) {
    return (
      <Card className="bg-primary/[0.03] border-primary/10">
        <CardContent className="p-5 sm:p-6">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            Tonight's dinner
          </p>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-lg sm:text-xl font-serif font-semibold text-foreground">
              {todayDay.meal_name}
            </h2>
            <span className="text-xs text-primary font-medium">✓ Logged</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Dinner logged. Your week is on track.
          </p>
          {streak > 0 && (
            <div className="flex items-center gap-1.5 mt-3">
              <Flame className={`w-3.5 h-3.5 ${streak >= 7 ? "text-accent" : streak >= 3 ? "text-accent" : "text-muted-foreground"}`} />
              <span className="text-xs font-medium text-foreground">Dinner streak: {streak} nights</span>
              <span className="text-xs text-muted-foreground hidden sm:inline">· {streakMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  // Build subtitle
  const subtextParts: string[] = [];
  if (todayDay) {
    if (todayDay.prep_time_minutes) subtextParts.push(`${todayDay.prep_time_minutes} min prep`);
    if (todayDay.cuisine_type) subtextParts.push(todayDay.cuisine_type);
    const mode = MODE_CONFIG[todayDay.meal_mode];
    if (todayDay.meal_mode !== "cook") subtextParts.push(mode.label);
  }

  const submitCheckIn = async (action: QuickAction, orderNote?: string) => {
    if (!todayDay) return;
    setSelectedAction(action);
    setSaving(true);

    const tags = actionToTags(action);
    const effort = actionToEffort(action);
    const { error: ciErr } = await supabase.from("evening_checkins").insert({
      plan_day_id: todayDay.id,
      household_id: householdId,
      tags,
      effort_level: effort,
      outcome: deriveCheckInOutcome(tags, effort),
    });

    if (ciErr) {
      toast({ variant: "destructive", title: "Check-in failed", description: ciErr.message });
      setSaving(false);
      setSelectedAction(null);
      return;
    }

    // Capture what they ordered as meal feedback notes so the planner can learn from it.
    if ((action === "ordered_instead" || action === "ordered_different") && orderNote && orderNote.trim()) {
      await supabase.from("meal_feedback").insert({
        household_id: householdId,
        plan_day_id: todayDay.id,
        meal_name: `Ordered: ${orderNote.trim()}`,
        feedback: "okay",
        notes: orderNote.trim(),
      });
    }

    onFeedback(todayDay, actionToFeedback(action));

    // Reward moment: recompute momentum with tonight's log included.
    const optimistic: CheckInRecord[] = [{ created_at: new Date().toISOString() }, ...records];
    setReward({
      streak: computeStreak(optimistic),
      previousStreak: streakState.current,
      total: new Set(optimistic.map((r) => toDateKey(new Date(r.created_at)))).size,
      weekLogged: countLoggedThisWeek(optimistic),
    });
    setRecords(optimistic);

    setSmartLine(generateSmartLine(action, todayDay));
    setDone(true);
    setSaving(false);
    setShowOrderedInput(false);
    setTimeout(() => onCheckedIn(todayDay.id), 6000);

  };

  const handleQuickAction = (action: QuickAction) => {
    if (action === "ordered_instead" || action === "ordered_different") {
      setSelectedAction(action);
      setShowOrderedInput(true);
      return;
    }
    void submitCheckIn(action);
  };

  const activeActions = todayDay && isTakeoutMode(todayDay) ? TAKEOUT_ACTIONS : COOK_ACTIONS;

  // Empty state
  if (!todayDay || !todayDay.meal_name) {
    return (
      <Card className="border-dashed border-border/60 bg-card/50">
        <CardContent className="p-5 sm:p-6">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            Tonight's dinner
          </p>
          <h2 className="text-xl font-serif font-semibold text-foreground/70 mb-1">
            Tonight is open
          </h2>
          <p className="text-sm text-muted-foreground mb-5">
            No dinner planned for {dayName}. What sounds good?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="rounded-full gap-1.5 text-xs h-9 px-4">
              <Plus className="w-3.5 h-3.5" /> Quick dinner idea
            </Button>
            <Button variant="outline" size="sm" className="rounded-full gap-1.5 text-xs h-9 px-4">
              <ShoppingBag className="w-3.5 h-3.5" /> Order takeout
            </Button>
            <Button variant="outline" size="sm" className="rounded-full gap-1.5 text-xs h-9 px-4">
              <Ban className="w-3.5 h-3.5" /> Skip tonight
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Done state — the reward moment
  if (done) {
    if (reward) {
      return (
        <CheckInReward
          streak={reward.streak}
          previousStreak={reward.previousStreak}
          totalCheckIns={reward.total}
          weekLogged={reward.weekLogged}
          smartLine={smartLine}
          householdName={householdName}
        />
      );
    }
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
      >
        <Card className="bg-primary/[0.04] border-primary/10">
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-4 h-4 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground mb-0.5">{smartLine}</p>
                <p className="text-xs text-muted-foreground">
                  Thanks. We'll use this to improve next week's plan.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    );
  }


  // Main dinner card
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <Card className="border-primary/10 shadow-sm">
        <CardContent className="p-5 sm:p-6">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            Tonight's dinner
          </p>

          <h2 className="text-xl sm:text-2xl font-serif font-semibold text-foreground mb-1">
            {todayDay.meal_name}
          </h2>

          {subtextParts.length > 0 && (
            <p className="text-sm text-muted-foreground mb-1">
              {subtextParts.join(" · ")}
            </p>
          )}

          <p className="text-xs text-muted-foreground mb-4">
            Your plan gets smarter when you check in.
          </p>

          {/* Streak inline */}
          {streak > 0 && (
            <div className="flex items-center gap-1.5 mb-4 px-3 py-2 rounded-lg bg-muted/40">
              <motion.div
                animate={streak >= 3 ? { scale: [1, 1.15, 1] } : {}}
                transition={{ repeat: Infinity, duration: 2, ease: "easeInOut" }}
              >
                <Flame className={`w-4 h-4 ${streak >= 7 ? "text-accent" : streak >= 3 ? "text-accent" : "text-muted-foreground"}`} />
              </motion.div>
              <span className="text-sm font-semibold text-foreground">Dinner streak: {streak} nights</span>
              <span className="text-xs text-muted-foreground hidden sm:inline ml-1">· {streakMessage}</span>
            </div>
          )}

          {/* Quick feedback buttons */}
          <div className="grid grid-cols-2 gap-2">
            {activeActions.map((action) => {
              const isSelected = selectedAction === action.value;
              const isPositive = action.sentiment === "positive";
              return (
                <Button
                  type="button"
                  variant="outline"
                  key={action.value}
                  onClick={() => handleQuickAction(action.value)}
                  disabled={saving}
                  className={`
                    relative flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-3 rounded-xl text-xs sm:text-sm font-medium
                    transition-all duration-200 border min-w-0 h-auto min-h-11 whitespace-normal
                    ${isSelected && saving
                      ? "border-primary bg-primary/10 text-primary scale-[0.97]"
                      : isPositive
                        ? "border-primary/20 bg-card text-foreground hover:border-primary/40 hover:bg-primary/[0.04] active:scale-[0.97]"
                        : "border-border bg-card text-foreground hover:border-muted-foreground/30 hover:bg-muted/30 active:scale-[0.97]"
                    }
                    disabled:opacity-50 disabled:pointer-events-none
                  `}
                >
                  <action.icon size={18} className="shrink-0" aria-hidden="true" />
                  <span>{action.label}</span>
                  {isSelected && saving && (
                    <div className="absolute right-2 sm:right-3 w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  )}
                </Button>
              );
            })}
          </div>

          {/* Inline "what did you order?" capture */}
          {showOrderedInput && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              transition={{ duration: 0.25 }}
              className="mt-3 overflow-hidden"
            >
              <div className="p-3 rounded-xl border border-primary/15 bg-primary/[0.03]">
                <label className="block text-xs font-medium text-foreground mb-1.5">
                  {selectedAction === "ordered_different"
                    ? <>What did you order instead? <span className="text-muted-foreground font-normal">(optional)</span></>
                    : <>What did you order? <span className="text-muted-foreground font-normal">(optional)</span></>}
                </label>
                <div className="flex gap-2">
                  <Input
                    value={orderedDetail}
                    onChange={(e) => setOrderedDetail(e.target.value)}
                    placeholder="e.g. Thai curry from Bangkok Bistro"
                    disabled={saving}
                    className="h-9 text-sm"
                    autoFocus
                  />
                  <Button
                    size="sm"
                    onClick={() => submitCheckIn(selectedAction === "ordered_different" ? "ordered_different" : "ordered_instead", orderedDetail)}
                    disabled={saving}
                    className="h-9"
                  >
                    {saving ? "Saving…" : "Log it"}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground mt-2 leading-relaxed">
                  ✨ This helps us improve your future weekly dinner plans — we'll learn which takeout fits {dayName} nights.
                </p>
                <button
                  type="button"
                  onClick={() => { setShowOrderedInput(false); setSelectedAction(null); setOrderedDetail(""); }}
                  className="text-[11px] text-muted-foreground hover:text-foreground mt-2 underline-offset-2 hover:underline"
                  disabled={saving}
                >
                  Skip and just log it
                </button>
              </div>
            </motion.div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default DailyDinnerCard;

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ArrowRight, ArrowLeft, ChefHat, Loader2, X, Plus, Sparkles, Leaf } from "lucide-react";
import { DAYS } from "./types";
import { countSetupNights } from "@/lib/nightCounts";

export interface PlanSetupData {
  takeoutCount: number;
  takeoutDays: number[];
  dineOutCount: number;
  dineOutDays: number[];
  leftoverCount: number;
  leftoverDays: number[];
  specialMeals: string[];
  weekIntensity: "relaxed" | "normal" | "busy";
  lockedSavedMeals: string[];
  savedMealDayAssignments: Record<string, number>;
  weekContextTags: string[];
  partialWeek?: { startDay: number; dayCount: number };
  /** Set only when a plan already exists for this week. */
  weekTarget?: "next_week" | "replace_rest";
}

export interface ExistingWeekInfo {
  /** Dinners already logged this week (check-in or rating). */
  loggedCount: number;
  /** False when no days are left after today. */
  canReplaceRest: boolean;
}

export interface SavedMealOption {
  id: string;
  meal_name: string;
  meal_description: string | null;
  frequency: string;
}

interface WeeklyPlanSetupProps {
  onGenerate: (data: PlanSetupData) => void;
  generating: boolean;
  householdName?: string;
  savedMeals?: SavedMealOption[];
  /** If set, only plan these day indices (0=Mon..6=Sun) */
  planningDays?: number[];
  /** Label to show instead of "this week's" */
  planLabel?: string;
  /** Default takeout night count from household preferences */
  defaultTakeoutCount?: number;
  /** When a plan already exists for this week, the summary step asks which week to plan. */
  existingWeek?: ExistingWeekInfo;
}

const WEEK_CONTEXT_OPTIONS = [
  { value: "chaotic_week", label: "Chaotic week", emoji: "🌪️", desc: "Maximize convenience" },
  { value: "budget_week", label: "Budget-tight", emoji: "💰", desc: "Affordable meals" },
  { value: "sports_week", label: "Sports week", emoji: "⚽", desc: "High energy meals" },
  { value: "guests_visiting", label: "Guests visiting", emoji: "🏠", desc: "Bigger portions" },
  { value: "one_parent_traveling", label: "Solo parenting", emoji: "✈️", desc: "Simpler meals" },
  { value: "low_cleanup_week", label: "Low cleanup", emoji: "🍳", desc: "One-pot meals" },
  { value: "sick_week", label: "Sick week", emoji: "🤒", desc: "Comfort food" },
  { value: "high_protein_week", label: "High protein", emoji: "💪", desc: "Protein-focused" },
  { value: "newborn_in_house", label: "Newborn at home", emoji: "👶", desc: "Very easy meals" },
];

// Seasonal produce and meal ideas by month
const SEASONAL_DATA: Record<number, { produce: { name: string; emoji: string }[]; mealIdeas: string[] }> = {
  0: { // January
    produce: [{ name: "Citrus", emoji: "🍊" }, { name: "Kale", emoji: "🥬" }, { name: "Sweet Potatoes", emoji: "🍠" }, { name: "Squash", emoji: "🎃" }, { name: "Turnips", emoji: "🥔" }, { name: "Beets", emoji: "🫒" }],
    mealIdeas: ["Roasted butternut squash soup", "Citrus-glazed salmon", "Kale & white bean stew"],
  },
  1: { // February
    produce: [{ name: "Brussels Sprouts", emoji: "🥦" }, { name: "Cabbage", emoji: "🥬" }, { name: "Leeks", emoji: "🧅" }, { name: "Turnips", emoji: "🥔" }, { name: "Grapefruit", emoji: "🍊" }, { name: "Parsnips", emoji: "🥕" }],
    mealIdeas: ["Braised cabbage with sausage", "Leek & potato soup", "Roasted Brussels sprouts pasta"],
  },
  2: { // March
    produce: [{ name: "Artichokes", emoji: "🌿" }, { name: "Asparagus", emoji: "🌱" }, { name: "Peas", emoji: "🫛" }, { name: "Spinach", emoji: "🍃" }, { name: "Radishes", emoji: "🔴" }, { name: "Green Onions", emoji: "🧅" }],
    mealIdeas: ["Spring pea risotto", "Asparagus & lemon pasta", "Spinach & artichoke frittata"],
  },
  3: { // April
    produce: [{ name: "Spinach", emoji: "🍃" }, { name: "Mangoes", emoji: "🥭" }, { name: "Radishes", emoji: "🔴" }, { name: "Peas", emoji: "🫛" }, { name: "Strawberries", emoji: "🍓" }, { name: "Asparagus", emoji: "🌱" }, { name: "Artichoke", emoji: "🌿" }, { name: "Kale", emoji: "🥬" }, { name: "Arugula", emoji: "🥗" }, { name: "Pineapple", emoji: "🍍" }],
    mealIdeas: ["Strawberry spinach salad with grilled chicken", "Mango shrimp tacos", "Asparagus & pea spring pasta"],
  },
  4: { // May
    produce: [{ name: "Strawberries", emoji: "🍓" }, { name: "Cherries", emoji: "🍒" }, { name: "Zucchini", emoji: "🥒" }, { name: "Snap Peas", emoji: "🫛" }, { name: "Apricots", emoji: "🍑" }, { name: "Fava Beans", emoji: "🫘" }],
    mealIdeas: ["Grilled zucchini & halloumi skewers", "Cherry tomato & snap pea stir-fry", "Strawberry basil chicken salad"],
  },
  5: { // June
    produce: [{ name: "Tomatoes", emoji: "🍅" }, { name: "Peaches", emoji: "🍑" }, { name: "Blueberries", emoji: "🫐" }, { name: "Corn", emoji: "🌽" }, { name: "Bell Peppers", emoji: "🫑" }, { name: "Cucumbers", emoji: "🥒" }],
    mealIdeas: ["Grilled peach & burrata salad", "Fresh corn & tomato tacos", "Blueberry BBQ chicken"],
  },
  6: { // July
    produce: [{ name: "Watermelon", emoji: "🍉" }, { name: "Tomatoes", emoji: "🍅" }, { name: "Corn", emoji: "🌽" }, { name: "Green Beans", emoji: "🫘" }, { name: "Peaches", emoji: "🍑" }, { name: "Eggplant", emoji: "🍆" }],
    mealIdeas: ["Caprese with heirloom tomatoes", "Grilled corn & black bean bowls", "Eggplant parmesan"],
  },
  7: { // August
    produce: [{ name: "Tomatoes", emoji: "🍅" }, { name: "Peppers", emoji: "🫑" }, { name: "Figs", emoji: "🫒" }, { name: "Melons", emoji: "🍈" }, { name: "Plums", emoji: "🫐" }, { name: "Basil", emoji: "🌿" }],
    mealIdeas: ["Fresh tomato basil pasta", "Stuffed bell peppers", "Fig & prosciutto flatbread"],
  },
  8: { // September
    produce: [{ name: "Apples", emoji: "🍎" }, { name: "Grapes", emoji: "🍇" }, { name: "Pumpkin", emoji: "🎃" }, { name: "Sweet Potatoes", emoji: "🍠" }, { name: "Cauliflower", emoji: "🥦" }, { name: "Pears", emoji: "🍐" }],
    mealIdeas: ["Apple cider pork chops", "Roasted pumpkin curry", "Cauliflower mac & cheese"],
  },
  9: { // October
    produce: [{ name: "Pumpkin", emoji: "🎃" }, { name: "Cranberries", emoji: "🔴" }, { name: "Apples", emoji: "🍎" }, { name: "Brussels Sprouts", emoji: "🥦" }, { name: "Squash", emoji: "🧡" }, { name: "Beets", emoji: "🫒" }],
    mealIdeas: ["Butternut squash mac & cheese", "Cranberry chicken with roasted beets", "Pumpkin & sage risotto"],
  },
  10: { // November
    produce: [{ name: "Sweet Potatoes", emoji: "🍠" }, { name: "Pomegranate", emoji: "🔴" }, { name: "Pears", emoji: "🍐" }, { name: "Parsnips", emoji: "🥕" }, { name: "Turnips", emoji: "🥔" }, { name: "Kale", emoji: "🥬" }],
    mealIdeas: ["Sweet potato & black bean chili", "Pomegranate glazed chicken", "Kale & pear harvest salad"],
  },
  11: { // December
    produce: [{ name: "Citrus", emoji: "🍊" }, { name: "Pomegranate", emoji: "🔴" }, { name: "Cranberries", emoji: "🫐" }, { name: "Winter Squash", emoji: "🎃" }, { name: "Chestnuts", emoji: "🌰" }, { name: "Parsnips", emoji: "🥕" }],
    mealIdeas: ["Citrus herb roast chicken", "Cranberry walnut stuffed squash", "Chestnut & mushroom pasta"],
  },
};

const getSeasonalData = () => {
  const month = new Date().getMonth();
  const monthName = new Date().toLocaleString("en-US", { month: "long" });
  return { ...SEASONAL_DATA[month], monthName };
};

const ALL_STEPS = ["takeout", "dine_out", "leftovers", "saved", "specials", "context", "intensity", "confirm"] as const;
type Step = typeof ALL_STEPS[number];

const WeeklyPlanSetup = ({ onGenerate, generating, householdName, savedMeals = [], planningDays, planLabel, defaultTakeoutCount = 0, existingWeek }: WeeklyPlanSetupProps) => {
  const [weekTarget, setWeekTarget] = useState<"next_week" | "replace_rest">("next_week");
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("takeout");

  const availableDayIndices = planningDays || DAYS.map((_, i) => i);
  const isPartialWeek = !!planningDays && planningDays.length < 7;
  const totalPlanDays = availableDayIndices.length;
  const maxTakeout = Math.min(3, Math.max(0, totalPlanDays - 1));

  const initialTakeout = Math.max(0, Math.min(maxTakeout, Math.round(defaultTakeoutCount || 0)));
  const [takeoutCount, setTakeoutCount] = useState(initialTakeout);
  const [takeoutDays, setTakeoutDays] = useState<number[]>([]);
  const [dineOutCount, setDineOutCount] = useState(0);
  const [dineOutDays, setDineOutDays] = useState<number[]>([]);
  const [leftoverCount, setLeftoverCount] = useState(0);
  const [leftoverDays, setLeftoverDays] = useState<number[]>([]);
  const [lockedSavedMeals, setLockedSavedMeals] = useState<string[]>([]);
  const [savedMealDayAssignments, setSavedMealDayAssignments] = useState<Record<string, number>>({});
  const [specialMeals, setSpecialMeals] = useState<string[]>([]);
  const [selectedProduce, setSelectedProduce] = useState<string[]>([]);
  const [mealInput, setMealInput] = useState("");
  const [weekIntensity, setWeekIntensity] = useState<"relaxed" | "normal" | "busy">("normal");
  const [weekContextTags, setWeekContextTags] = useState<string[]>([]);

  useEffect(() => {
    if (!open) {
      const clamped = Math.max(0, Math.min(maxTakeout, Math.round(defaultTakeoutCount || 0)));
      setTakeoutCount(clamped);
      setTakeoutDays((prev) => prev.slice(0, clamped));
    }
  }, [defaultTakeoutCount, maxTakeout, open]);

  // Skip "saved" step if no saved meals; skip "leftovers" for very short plans (<=2 days)
  const activeSteps: readonly Step[] = ALL_STEPS.filter(s => {
    if (s === "saved" && savedMeals.length === 0) return false;
    if (s === "leftovers" && totalPlanDays <= 2) return false;
    return true;
  });

  const stepIdx = activeSteps.indexOf(step);

  // Days already taken by takeout or leftovers
  const takenDays = new Set([...takeoutDays, ...dineOutDays, ...leftoverDays]);
  // Days already assigned to a saved meal
  const assignedDays = new Set(Object.values(savedMealDayAssignments));

  const canAdvance = () => {
    if (step === "takeout" && takeoutCount > 0 && takeoutDays.length < takeoutCount) return false;
    if (step === "dine_out" && dineOutCount > 0 && dineOutDays.length < dineOutCount) return false;
    if (step === "leftovers" && leftoverCount > 0 && leftoverDays.length < leftoverCount) return false;
    return true;
  };

  const disabledAdvanceHint = (() => {
    if (step === "takeout" && takeoutCount > 0 && takeoutDays.length < takeoutCount) {
      const remaining = takeoutCount - takeoutDays.length;
      return `Pick ${remaining === takeoutCount ? (takeoutCount === 1 ? "which night is" : `${takeoutCount} nights for`) : `${remaining} more`} takeout, or choose No takeout.`;
    }
    if (step === "dine_out" && dineOutCount > 0 && dineOutDays.length < dineOutCount) {
      const remaining = dineOutCount - dineOutDays.length;
      return `Pick ${remaining === dineOutCount ? (dineOutCount === 1 ? "which night is" : `${dineOutCount} nights for`) : `${remaining} more`} dine out, or choose No dine out.`;
    }
    if (step === "leftovers" && leftoverCount > 0 && leftoverDays.length < leftoverCount) {
      const remaining = leftoverCount - leftoverDays.length;
      return `Pick ${remaining === leftoverCount ? (leftoverCount === 1 ? "which night is" : `${leftoverCount} nights for`) : `${remaining} more`} leftovers, or choose No leftovers.`;
    }
    return null;
  })();

  const next = () => {
    if (stepIdx < activeSteps.length - 1) setStep(activeSteps[stepIdx + 1]);
  };
  const back = () => {
    if (stepIdx > 0) setStep(activeSteps[stepIdx - 1]);
  };

  const toggleDay = (dayIdx: number, list: number[], setList: (v: number[]) => void, max: number) => {
    if (list.includes(dayIdx)) {
      setList(list.filter((d) => d !== dayIdx));
    } else if (list.length < max) {
      setList([...list, dayIdx]);
    }
  };

  const toggleSavedMeal = (mealName: string) => {
    setLockedSavedMeals(prev => {
      if (prev.includes(mealName)) {
        const newAssignments = { ...savedMealDayAssignments };
        delete newAssignments[mealName];
        setSavedMealDayAssignments(newAssignments);
        return prev.filter(m => m !== mealName);
      }
      return prev.length < 5 ? [...prev, mealName] : prev;
    });
  };

  const assignDayToMeal = (mealName: string, dayIdx: number | null) => {
    setSavedMealDayAssignments(prev => {
      const next = { ...prev };
      if (dayIdx === null) {
        delete next[mealName];
      } else {
        next[mealName] = dayIdx;
      }
      return next;
    });
  };

  const addSpecialMeal = () => {
    const trimmed = mealInput.trim();
    if (trimmed && specialMeals.length < 5 && !specialMeals.includes(trimmed)) {
      setSpecialMeals([...specialMeals, trimmed]);
      setMealInput("");
    }
  };

  const toggleContextTag = (tag: string) => {
    setWeekContextTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const handleGenerate = () => {
    const data: PlanSetupData = {
      takeoutCount,
      takeoutDays,
      dineOutCount,
      dineOutDays,
      leftoverCount,
      leftoverDays,
      specialMeals: [
        ...specialMeals,
        ...(selectedProduce.length > 0 ? [`Use seasonal produce: ${selectedProduce.join(", ")}`] : []),
      ],
      weekIntensity,
      lockedSavedMeals,
      savedMealDayAssignments,
      weekContextTags,
    };
    if (existingWeek) data.weekTarget = weekTarget;
    if (isPartialWeek && planningDays) {
      data.partialWeek = {
        startDay: planningDays[0],
        dayCount: planningDays.length,
      };
    }
    onGenerate(data);
  };

  const intensityOptions = [
    { value: "relaxed" as const, label: "Relaxed week", desc: "Room to cook — leans into longer, satisfying meals." },
    { value: "normal" as const, label: "Normal week", desc: "Balanced mix — realistic for the actual week you're walking into." },
    { value: "busy" as const, label: "Busy week", desc: "Survival mode — fast, low-decision dinners you'll actually finish." },
  ];

  const setupNightCounts = countSetupNights({
    totalDays: totalPlanDays,
    takeoutDays,
    dineOutDays,
    leftoverDays,
  });
  const cookNights = setupNightCounts.cook;

  const frequencyLabel: Record<string, string> = {
    every_week: "Weekly",
    every_other_week: "Bi-weekly",
    once_a_month: "Monthly",
    occasionally: "Occasional",
  };

  // Max counts depend on available days
  const maxDineOut = Math.min(2, Math.max(0, totalPlanDays - takeoutCount - 1));
  const maxLeftover = Math.min(2, Math.max(0, totalPlanDays - takeoutCount - dineOutCount - 1));

  const bannerLabel = planLabel || "this week's dinners";
  const buttonLabel = planLabel ? `Generate ${planLabel.toLowerCase()}` : "Generate this week's plan";

  return (
    <>
      {/* Banner */}
      <Card className="border-primary/20 bg-primary/[0.03] shadow-sm">
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Sparkles className="w-4 h-4 text-primary shrink-0" />
                <h2 className="text-base sm:text-xl font-serif font-semibold text-foreground">
                  Decide {bannerLabel} once.
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground">
                {isPartialWeek
                  ? `A realistic ${totalPlanDays}-day plan for ${householdName ? `${householdName}` : "your family"} — no 5pm "what's for dinner?" spiral.`
                  : `One plan, built around ${householdName ? `${householdName}'s` : "your family's"} real week. No decision fatigue, less food waste, dinner you'll actually follow through on.`}
              </p>
            </div>
            <Button onClick={() => setOpen(true)} className="gap-2 shrink-0 w-full sm:w-auto">
              <ChefHat className="w-4 h-4" />
              {buttonLabel}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Step-by-step modal */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md p-0 gap-0 overflow-hidden max-h-[85vh] flex flex-col w-[calc(100%-2rem)] mx-auto">
          {/* Progress bar */}
          <div className="h-1 bg-muted shrink-0">
            <motion.div
              className="h-full bg-primary rounded-full"
              initial={false}
              animate={{ width: `${((stepIdx + 1) / activeSteps.length) * 100}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>

          <div className="p-4 sm:p-6 flex-1 overflow-y-auto min-h-0">
            <DialogHeader className="mb-4 sm:mb-5">
              <DialogTitle className="text-base sm:text-lg font-serif">
                {step === "takeout" && "Takeout nights"}
                {step === "dine_out" && "Dine out nights"}
                {step === "leftovers" && "Leftover nights"}
                {step === "saved" && "Include saved meals"}
                {step === "specials" && "Special & seasonal requests"}
                {step === "context" && "What's happening this week?"}
                {step === "intensity" && "Week intensity"}
                {step === "confirm" && "Ready to generate"}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Step {stepIdx + 1} of {activeSteps.length} in weekly plan setup
              </DialogDescription>
            </DialogHeader>

            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
              >
                {/* Step: Takeout */}
                {step === "takeout" && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Do you want to plan any takeout nights{isPartialWeek ? " for these days" : " this week"}?
                    </p>
                    <div className="flex gap-2">
                      {Array.from({ length: maxTakeout + 1 }, (_, n) => n).map((n) => (
                        <button
                          key={n}
                          onClick={() => { setTakeoutCount(n); if (n === 0) setTakeoutDays([]); }}
                          className={`flex-1 py-2.5 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-medium border transition-all
                            ${takeoutCount === n
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-card text-foreground hover:border-primary/30"
                            }`}
                        >
                          {n === 0 ? "No takeout" : `${n} night${n > 1 ? "s" : ""}`}
                        </button>
                      ))}
                    </div>
                    {takeoutCount > 0 && (
                      <div>
                        <p className="text-[11px] sm:text-xs text-muted-foreground mb-2">Which day{takeoutCount > 1 ? "s" : ""}?</p>
                        <div className="flex flex-wrap gap-1.5 sm:gap-2">
                          {availableDayIndices.map((i) => {
                            const selected = takeoutDays.includes(i);
                            const disabled = !selected && takeoutDays.length >= takeoutCount;
                            return (
                              <button
                                key={i}
                                disabled={disabled}
                                onClick={() => toggleDay(i, takeoutDays, setTakeoutDays, takeoutCount)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-medium border transition-all
                                  ${selected ? "border-primary bg-primary/10 text-primary" : disabled ? "border-border bg-muted/30 text-muted-foreground/40" : "border-border bg-card text-foreground hover:border-primary/30"}`}
                              >
                                {DAYS[i].slice(0, 3)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Step: Dine Out */}
                {step === "dine_out" && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Any nights you'd like to dine out{isPartialWeek ? " during these days" : " this week"}?
                    </p>
                    <div className="flex gap-2">
                      {Array.from({ length: maxDineOut + 1 }, (_, n) => n).map((n) => (
                        <button
                          key={n}
                          onClick={() => { setDineOutCount(n); if (n === 0) setDineOutDays([]); }}
                          className={`flex-1 py-2.5 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-medium border transition-all
                            ${dineOutCount === n
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-card text-foreground hover:border-primary/30"
                            }`}
                        >
                          {n === 0 ? "No dine out" : `${n} night${n > 1 ? "s" : ""}`}
                        </button>
                      ))}
                    </div>
                    {dineOutCount > 0 && (
                      <div>
                        <p className="text-[11px] sm:text-xs text-muted-foreground mb-2">Which day{dineOutCount > 1 ? "s" : ""}?</p>
                        <div className="flex flex-wrap gap-1.5 sm:gap-2">
                          {availableDayIndices.map((i) => {
                            const selected = dineOutDays.includes(i);
                            const taken = takeoutDays.includes(i);
                            const disabled = taken || (!selected && dineOutDays.length >= dineOutCount);
                            return (
                              <button
                                key={i}
                                disabled={disabled}
                                onClick={() => toggleDay(i, dineOutDays, setDineOutDays, dineOutCount)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-medium border transition-all
                                  ${selected ? "border-primary bg-primary/10 text-primary" : disabled ? "border-border bg-muted/30 text-muted-foreground/40" : "border-border bg-card text-foreground hover:border-primary/30"}`}
                              >
                                {DAYS[i].slice(0, 3)}{taken ? " 🛍" : ""}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Step: Leftovers */}
                {step === "leftovers" && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Do you want to schedule leftover nights?
                    </p>
                    <div className="flex gap-2">
                      {Array.from({ length: maxLeftover + 1 }, (_, n) => n).map((n) => (
                        <button
                          key={n}
                          onClick={() => { setLeftoverCount(n); if (n === 0) setLeftoverDays([]); }}
                          className={`flex-1 py-2.5 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-medium border transition-all
                            ${leftoverCount === n
                              ? "border-primary bg-primary/10 text-primary"
                              : "border-border bg-card text-foreground hover:border-primary/30"
                            }`}
                        >
                          {n === 0 ? "No leftovers" : `${n} night${n > 1 ? "s" : ""}`}
                        </button>
                      ))}
                    </div>
                    {leftoverCount > 0 && (
                      <div>
                        <p className="text-[11px] sm:text-xs text-muted-foreground mb-2">Which day{leftoverCount > 1 ? "s" : ""}?</p>
                        <div className="flex flex-wrap gap-1.5 sm:gap-2">
                          {availableDayIndices.map((i) => {
                            const selected = leftoverDays.includes(i);
                            const taken = takeoutDays.includes(i) || dineOutDays.includes(i);
                            const disabled = taken || (!selected && leftoverDays.length >= leftoverCount);
                            return (
                              <button
                                key={i}
                                disabled={disabled}
                                onClick={() => toggleDay(i, leftoverDays, setLeftoverDays, leftoverCount)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-medium border transition-all
                                  ${selected ? "border-primary bg-primary/10 text-primary" : disabled ? "border-border bg-muted/30 text-muted-foreground/40" : "border-border bg-card text-foreground hover:border-primary/30"}`}
                              >
                                {DAYS[i].slice(0, 3)}{taken ? " 🍽" : ""}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Step: Saved Meals */}
                {step === "saved" && (
                  <div className="space-y-3 sm:space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Pick any saved meals you definitely want{isPartialWeek ? " in these days" : " this week"}.
                    </p>
                    <div className="space-y-2 max-h-[220px] sm:max-h-[260px] overflow-y-auto pr-1 -mr-1">
                      {savedMeals.map((meal) => {
                        const isSelected = lockedSavedMeals.includes(meal.meal_name);
                        const assignedDay = savedMealDayAssignments[meal.meal_name];
                        return (
                          <div key={meal.id} className="space-y-1.5">
                            <button
                              onClick={() => toggleSavedMeal(meal.meal_name)}
                              className={`w-full text-left px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border transition-all flex items-start gap-2.5 sm:gap-3
                                ${isSelected
                                  ? "border-primary bg-primary/10"
                                  : "border-border bg-card hover:border-primary/30"
                                }`}
                            >
                              <div className={`mt-0.5 w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors
                                ${isSelected ? "border-primary bg-primary" : "border-muted-foreground/30"}`}>
                                {isSelected && (
                                  <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                                  <p className={`text-xs sm:text-sm font-medium truncate ${isSelected ? "text-primary" : "text-foreground"}`}>
                                    {meal.meal_name}
                                  </p>
                                  <span className="text-[10px] text-muted-foreground/60 shrink-0">
                                    {frequencyLabel[meal.frequency] || meal.frequency}
                                  </span>
                                </div>
                                {meal.meal_description && (
                                  <p className="text-[11px] sm:text-xs text-muted-foreground truncate mt-0.5">{meal.meal_description}</p>
                                )}
                              </div>
                            </button>

                            {/* Day assignment for selected meal */}
                            {isSelected && (
                              <div className="pl-7 sm:pl-9">
                                <p className="text-[10px] sm:text-[11px] text-muted-foreground mb-1.5">
                                  Assign to a day? <span className="text-muted-foreground/50">(optional)</span>
                                </p>
                                <div className="flex flex-wrap gap-1">
                                  {availableDayIndices.map((i) => {
                                    const isTaken = takenDays.has(i);
                                    const isAssignedToOther = assignedDays.has(i) && assignedDay !== i;
                                    const isAssignedHere = assignedDay === i;
                                    const disabled = isTaken || isAssignedToOther;
                                    return (
                                      <button
                                        key={i}
                                        disabled={disabled}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          assignDayToMeal(meal.meal_name, isAssignedHere ? null : i);
                                        }}
                                        className={`px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-medium border transition-all
                                          ${isAssignedHere
                                            ? "border-primary bg-primary/15 text-primary"
                                            : disabled
                                            ? "border-border/50 bg-muted/20 text-muted-foreground/30"
                                            : "border-border bg-card text-muted-foreground hover:border-primary/30 hover:text-foreground"
                                          }`}
                                      >
                                        {DAYS[i].slice(0, 3)}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground">
                      {lockedSavedMeals.length > 0
                        ? `${lockedSavedMeals.length} meal${lockedSavedMeals.length > 1 ? "s" : ""} locked in`
                        : "Optional — skip if no preference."}
                    </p>
                  </div>
                )}

                {/* Step: Special & Seasonal meals */}
                {step === "specials" && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      Add a special request or try something seasonal{isPartialWeek ? "" : " this week"}.
                    </p>

                    {/* Seasonal section */}
                    {(() => {
                      const seasonal = getSeasonalData();
                      return (
                        <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3 space-y-2.5">
                          <div className="flex items-center gap-2">
                            <Leaf className="w-4 h-4 text-primary" />
                            <p className="text-xs sm:text-sm font-medium text-foreground">
                              What's in season — {seasonal.monthName}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {seasonal.produce.map((item) => {
                              const isSelected = selectedProduce.includes(item.name);
                              return (
                                <button
                                  key={item.name}
                                  onClick={() => {
                                    setSelectedProduce(prev =>
                                      isSelected ? prev.filter(p => p !== item.name) : [...prev, item.name]
                                    );
                                  }}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] sm:text-[11px] font-medium transition-all
                                    ${isSelected
                                      ? "bg-primary text-primary-foreground ring-2 ring-primary/30"
                                      : "bg-primary/10 text-primary hover:bg-primary/20"
                                    }`}
                                >
                                  {item.emoji} {item.name}
                                </button>
                              );
                            })}
                          </div>
                          {selectedProduce.length > 0 && (
                            <p className="text-[10px] text-primary/70 mt-1">
                              {selectedProduce.length} selected — we'll build meals around these
                            </p>
                          )}
                          <div className="border-t border-primary/10 pt-2">
                            <p className="text-[10px] sm:text-[11px] text-muted-foreground mb-1.5">Try a seasonal meal idea:</p>
                            <div className="flex flex-wrap gap-1.5">
                              {seasonal.mealIdeas.map((idea) => (
                                <button
                                  key={idea}
                                  onClick={() => {
                                    if (specialMeals.length < 5 && !specialMeals.includes(idea)) {
                                      setSpecialMeals([...specialMeals, idea]);
                                    }
                                  }}
                                  disabled={specialMeals.includes(idea)}
                                  className={`text-[10px] sm:text-xs px-2.5 py-1.5 rounded-lg border transition-all
                                    ${specialMeals.includes(idea)
                                      ? "border-primary/30 bg-primary/10 text-primary"
                                      : "border-border bg-card text-foreground hover:border-primary/30 hover:bg-primary/5"
                                    }`}
                                >
                                  + {idea}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Custom input */}
                    <div>
                      <p className="text-[10px] sm:text-[11px] text-muted-foreground mb-1.5">Or add your own request:</p>
                      <div className="flex gap-2">
                        <Input
                          value={mealInput}
                          onChange={(e) => setMealInput(e.target.value)}
                          placeholder="e.g. Taco Tuesday, kid-friendly pasta night"
                          className="text-xs sm:text-sm"
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSpecialMeal(); } }}
                        />
                        <Button variant="outline" size="icon" onClick={addSpecialMeal} disabled={!mealInput.trim()} className="shrink-0">
                          <Plus className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>

                    {specialMeals.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 sm:gap-2">
                        {specialMeals.map((m, i) => (
                          <Badge key={i} variant="secondary" className="gap-1 pr-1.5 text-[11px] sm:text-xs">
                            {m}
                            <button onClick={() => setSpecialMeals(specialMeals.filter((_, j) => j !== i))} className="ml-0.5 hover:text-destructive">
                              <X className="w-3 h-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}
                    <p className="text-[11px] sm:text-xs text-muted-foreground">Optional — skip if no preference.</p>
                  </div>
                )}

                {/* Step: Weekly Context */}
                {step === "context" && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      What's actually happening {isPartialWeek ? "the next few days" : "this week"}? Real context = a plan that survives Tuesday, not just one that looks good on Sunday.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {WEEK_CONTEXT_OPTIONS.map((opt) => {
                        const isSelected = weekContextTags.includes(opt.value);
                        return (
                          <button
                            key={opt.value}
                            onClick={() => toggleContextTag(opt.value)}
                            className={`text-left px-3 py-2.5 rounded-xl border transition-all flex items-start gap-2
                              ${isSelected
                                ? "border-primary bg-primary/10"
                                : "border-border bg-card hover:border-primary/30"
                              }`}
                          >
                            <span className="text-sm sm:text-base mt-0.5">{opt.emoji}</span>
                            <div className="min-w-0">
                              <p className={`text-[11px] sm:text-xs font-medium ${isSelected ? "text-primary" : "text-foreground"}`}>
                                {opt.label}
                              </p>
                              <p className="text-[10px] sm:text-[11px] text-muted-foreground leading-tight">{opt.desc}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] sm:text-xs text-muted-foreground">
                      {weekContextTags.length > 0
                        ? `${weekContextTags.length} context${weekContextTags.length > 1 ? "s" : ""} selected`
                        : "Optional — skip if it's a normal week."}
                    </p>
                  </div>
                )}

                {step === "intensity" && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      How much can you realistically pull off? We'll match the plan to the week you have, not the week you wish you had.
                    </p>
                    <div className="space-y-2">
                      {intensityOptions.map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => setWeekIntensity(opt.value)}
                          className={`w-full text-left px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border transition-all
                            ${weekIntensity === opt.value
                              ? "border-primary bg-primary/10"
                              : "border-border bg-card hover:border-primary/30"
                            }`}
                        >
                          <p className={`text-xs sm:text-sm font-medium ${weekIntensity === opt.value ? "text-primary" : "text-foreground"}`}>
                            {opt.label}
                          </p>
                          <p className="text-[11px] sm:text-xs text-muted-foreground">{opt.desc}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Step: Confirm */}
                {step === "confirm" && (
                  <div className="space-y-4">
                    {existingWeek && (
                      <div className="space-y-2">
                        <p className="text-xs sm:text-sm text-muted-foreground">You already have a plan for this week.</p>
                        {([
                          { value: "next_week" as const, label: "Plan next week", desc: "This week stays exactly as it is.", disabled: false },
                          {
                            value: "replace_rest" as const,
                            label: "Replace the rest of this week",
                            desc: existingWeek.canReplaceRest
                              ? "Today and earlier stay as they are. Only the days still ahead change."
                              : "No days are left after today.",
                            disabled: !existingWeek.canReplaceRest,
                          },
                        ]).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={opt.disabled}
                            aria-pressed={weekTarget === opt.value}
                            onClick={() => setWeekTarget(opt.value)}
                            className={`w-full text-left px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl border transition-all disabled:opacity-50
                              ${weekTarget === opt.value
                                ? "border-primary bg-primary/10"
                                : "border-border bg-card hover:border-primary/30"
                              }`}
                          >
                            <p className={`text-xs sm:text-sm font-medium ${weekTarget === opt.value ? "text-primary" : "text-foreground"}`}>
                              {opt.label}
                            </p>
                            <p className="text-[11px] sm:text-xs text-muted-foreground">{opt.desc}</p>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="bg-muted/40 rounded-xl p-3 sm:p-4 space-y-2">
                      {isPartialWeek && planningDays && (
                        <div className="flex justify-between text-xs sm:text-sm">
                          <span className="text-muted-foreground">Planning</span>
                          <span className="font-medium text-foreground">
                            Next {planningDays.length} day{planningDays.length !== 1 ? "s" : ""}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-xs sm:text-sm">
                        <span className="text-muted-foreground">Cook nights</span>
                        <span className="font-medium text-foreground">{cookNights}</span>
                      </div>
                      {takeoutCount > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm">
                          <span className="text-muted-foreground">Takeout</span>
                          <span className="font-medium text-foreground">{takeoutDays.map((d) => DAYS[d].slice(0, 3)).join(", ")}</span>
                        </div>
                      )}
                      {dineOutCount > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm">
                          <span className="text-muted-foreground">Dine out</span>
                          <span className="font-medium text-foreground">{dineOutDays.map((d) => DAYS[d].slice(0, 3)).join(", ")}</span>
                        </div>
                      )}
                      {leftoverCount > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm">
                          <span className="text-muted-foreground">Leftovers</span>
                          <span className="font-medium text-foreground">{leftoverDays.map((d) => DAYS[d].slice(0, 3)).join(", ")}</span>
                        </div>
                      )}
                      {lockedSavedMeals.length > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm gap-2">
                          <span className="text-muted-foreground shrink-0">Saved meals</span>
                          <span className="font-medium text-foreground text-right">
                            {lockedSavedMeals.map(m => {
                              const assignedDay = savedMealDayAssignments[m];
                              return assignedDay !== undefined ? `${m} (${DAYS[assignedDay].slice(0, 3)})` : m;
                            }).join(", ")}
                          </span>
                        </div>
                      )}
                      {selectedProduce.length > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm gap-2">
                          <span className="text-muted-foreground shrink-0">Seasonal produce</span>
                          <span className="font-medium text-foreground text-right">{selectedProduce.join(", ")}</span>
                        </div>
                      )}
                      {specialMeals.length > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm gap-2">
                          <span className="text-muted-foreground shrink-0">Special requests</span>
                          <span className="font-medium text-foreground text-right">{specialMeals.join(", ")}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-xs sm:text-sm">
                        <span className="text-muted-foreground">Week intensity</span>
                        <span className="font-medium text-foreground capitalize">{weekIntensity}</span>
                      </div>
                      {weekContextTags.length > 0 && (
                        <div className="flex justify-between text-xs sm:text-sm gap-2">
                          <span className="text-muted-foreground shrink-0">Context</span>
                          <span className="font-medium text-foreground text-right">
                            {weekContextTags.map(t => WEEK_CONTEXT_OPTIONS.find(o => o.value === t)?.label || t).join(", ")}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Navigation */}
            {disabledAdvanceHint && (
              <p className="mt-4 text-xs text-accent-foreground bg-accent/15 border border-accent/30 rounded-lg px-3 py-2" role="status">
                {disabledAdvanceHint}
              </p>
            )}
            <div className="flex justify-between mt-5 sm:mt-6">
              {stepIdx > 0 ? (
                <Button variant="ghost" size="sm" onClick={back} className="gap-1.5 text-xs sm:text-sm">
                  <ArrowLeft className="w-3.5 h-3.5" /> Back
                </Button>
              ) : (
                <div />
              )}

              {step === "confirm" ? (
                <Button
                  onClick={() => (existingWeek && weekTarget === "replace_rest" ? setConfirmReplace(true) : handleGenerate())}
                  disabled={generating}
                  className="gap-2 text-xs sm:text-sm"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {isPartialWeek ? "Building your quick plan..." : "Building your weekly plan..."}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Generate my plan
                    </>
                  )}
                </Button>
              ) : (
                <Button size="sm" onClick={next} disabled={!canAdvance()} className="gap-1.5 text-xs sm:text-sm">
                  {["specials", "saved", "context"].includes(step) ? "Skip / Next" : "Next"} <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmReplace} onOpenChange={setConfirmReplace}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the rest of this week?</AlertDialogTitle>
            <AlertDialogDescription>
              {existingWeek?.loggedCount === 1
                ? "1 dinner is already logged this week and will be kept."
                : `${existingWeek?.loggedCount ?? 0} dinners are already logged this week and will be kept.`}{" "}
              Today and earlier days stay exactly as they are. Only the days still ahead get new meals.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep this week</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmReplace(false); handleGenerate(); }}>
              Replace the rest
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default WeeklyPlanSetup;

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, TrendingUp, ChefHat, Clock, Flame, Zap, Info, Sparkles, Utensils, Target } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import type { WeeklyPlan, PlanDay } from "./types";
import { countPlanNights } from "@/lib/nightCounts";
import { sumPerServingMacros } from "@/lib/nutrition";
import { reconcileReuseClaim } from "../../../supabase/functions/_shared/mealBase";

interface RealityScoreProps {
  plan: WeeklyPlan;
  days?: PlanDay[];
  cookingTimeTolerance?: string | null;
  healthGoal?: string | null;
  numChildren?: number;
}

const TOLERANCE_MAX_PREP: Record<string, number> = {
  minimal: 15,
  low: 25,
  medium: 40,
  high: 60,
};

const TOLERANCE_LABEL: Record<string, string> = {
  minimal: "minimal (15 min)",
  low: "low (25 min)",
  medium: "medium (40 min)",
  high: "high (60 min)",
};

function getScoreTier(score: number) {
  if (score >= 80) return { label: "Very realistic", color: "text-primary", bg: "bg-primary", barColor: "bg-primary" };
  if (score >= 60) return { label: "Moderate", color: "text-accent", bg: "bg-accent", barColor: "bg-accent" };
  return { label: "Ambitious", color: "text-destructive", bg: "bg-destructive", barColor: "bg-destructive" };
}

function computeBreakdown(days: PlanDay[], healthGoal?: string | null) {
  if (!days.length) return null;

  const counts = countPlanNights(days);
  const cookDays = days.filter(d => d.meal_mode === "cook");
  const totalPrepMin = cookDays.reduce((s, d) => s + (d.prep_time_minutes || 0), 0);
  const avgPrep = cookDays.length ? Math.round(totalPrepMin / cookDays.length) : 0;
  const cookRatio = Math.round((counts.cook / days.length) * 100);
  const avgCal = Math.round(sumPerServingMacros(days).calories / days.length);
  const goalLabel = healthGoal?.trim() || "Balanced family eating";

  return [
    { icon: ChefHat, label: "Cook nights", value: `${counts.cook} of ${days.length}`, detail: `${cookRatio}%` },
    { icon: Utensils, label: "Leftover nights", value: `${counts.leftovers}`, detail: counts.leftovers === 1 ? "night" : "nights" },
    { icon: Zap, label: "Convenience nights", value: `${counts.convenience}`, detail: "takeout / dine out" },
    { icon: Clock, label: "Avg prep (cook)", value: `${avgPrep} min`, detail: avgPrep <= 25 ? "Quick" : avgPrep <= 40 ? "Medium" : "Long" },
    { icon: Flame, label: "Avg cal / serving", value: `${avgCal.toLocaleString()}`, detail: "per serving" },
    { icon: Target, label: "Health goal", value: goalLabel, detail: "" },
  ];
}

interface FactorScoreRow {
  label: string;
  desc: string;
  thisWeek: string;
  points: number;
}

function computeFactorDetails(
  days: PlanDay[],
  cookingTimeTolerance?: string | null,
  healthGoal?: string | null,
  numChildren = 0,
): FactorScoreRow[] {
  if (!days.length) return [];

  const counts = countPlanNights(days);
  const cookDays = days.filter(d => d.meal_mode === "cook");
  const cookRatio = counts.cook / days.length;

  // 1. Cook-to-convenience balance
  let cookAdj = 0;
  if (cookRatio > 0.85) cookAdj = -10;
  else if (cookRatio > 0.7) cookAdj = -3;
  else if (cookRatio >= 0.4) cookAdj = 6;
  else if (cookRatio >= 0.2) cookAdj = 2;
  else cookAdj = -4;
  const cookSummaryParts = [`${counts.cook} cook`];
  if (counts.leftovers > 0) cookSummaryParts.push(`${counts.leftovers} leftover${counts.leftovers === 1 ? "" : "s"}`);
  if (counts.convenience > 0) cookSummaryParts.push(`${counts.convenience} convenience`);

  // 2. Prep time vs tolerance
  const tol = cookingTimeTolerance || "medium";
  const maxPrep = TOLERANCE_MAX_PREP[tol] ?? 40;
  const cookPreps = cookDays.map(d => d.prep_time_minutes || 30);
  const avgPrep = cookPreps.length ? Math.round(cookPreps.reduce((a, b) => a + b, 0) / cookPreps.length) : 0;
  const overTolerance = cookPreps.filter(p => p > maxPrep).length;
  let prepAdj = 0;
  if (avgPrep > maxPrep + 15) prepAdj = -12;
  else if (avgPrep > maxPrep) prepAdj = -6;
  else if (avgPrep <= maxPrep * 0.7) prepAdj = 5;
  if (overTolerance >= 3) prepAdj -= 4;

  // 3. Cuisine variety
  const cuisines = cookDays.map(d => d.cuisine_type).filter(Boolean) as string[];
  const uniqueCuisines = new Set(cuisines).size;
  let varietyAdj = 0;
  if (cookDays.length >= 4) {
    const varietyRatio = uniqueCuisines / cookDays.length;
    if (varietyRatio >= 0.75) varietyAdj = 4;
    else if (varietyRatio >= 0.5) varietyAdj = 1;
    else varietyAdj = -4;
  }
  let consecutiveRepeats = 0;
  for (let i = 1; i < days.length; i++) {
    const a = days[i - 1].cuisine_type, b = days[i].cuisine_type;
    if (a && b && a === b) consecutiveRepeats++;
  }
  if (consecutiveRepeats > 0) varietyAdj -= consecutiveRepeats * 3;

  // 4. Calorie balance & health goal
  const cals = days.map(d => Number(d.calories) || 0).filter(c => c > 0);
  const avgCal = cals.length ? Math.round(cals.reduce((a, b) => a + b, 0) / cals.length) : 0;
  let calAdj = 0;
  if (cals.length >= 3) {
    const variance = cals.reduce((s, c) => s + Math.pow(c - avgCal, 2), 0) / cals.length;
    const stdev = Math.sqrt(variance);
    if (stdev / avgCal < 0.2) calAdj = 2;
    else if (stdev / avgCal > 0.5) calAdj = -3;
  }
  const goalLabel = healthGoal?.trim() || "Balanced family eating";

  // 5. Family context
  let familyAdj = 0;
  if (numChildren >= 2 && cookRatio > 0.7 && avgPrep > 30) familyAdj -= 4;

  return [
    {
      label: "Cook, leftover & convenience balance",
      desc: "A sustainable split between home-cooked dinners, leftovers, and takeout or dining out.",
      thisWeek: cookSummaryParts.join(", "),
      points: cookAdj,
    },
    {
      label: "Prep time vs. your comfort level",
      desc: `Compares average cook-night prep against your ${TOLERANCE_LABEL[tol] || tol} setting.`,
      thisWeek: cookDays.length ? `~${avgPrep} min avg across ${cookDays.length} cook nights` : "No cook nights",
      points: prepAdj,
    },
    {
      label: "Cuisine variety",
      desc: "Rewards mixing cuisines across the week without back-to-back repeats.",
      thisWeek: consecutiveRepeats > 0
        ? `${uniqueCuisines} cuisines, ${consecutiveRepeats} back-to-back repeat${consecutiveRepeats === 1 ? "" : "s"}`
        : `${uniqueCuisines} different cuisine${uniqueCuisines === 1 ? "" : "s"}, no back-to-back repeats`,
      points: varietyAdj,
    },
    {
      label: "Calorie steadiness & health goal",
      desc: `Steady per-serving energy aligned with your goal (${goalLabel}).`,
      thisWeek: avgCal ? `~${avgCal} cal/serving avg · ${goalLabel}` : goalLabel,
      points: calAdj,
    },
    {
      label: "Family & week context",
      desc: "Adjusts for household size, kids at home, and busy-week flags.",
      thisWeek: familyAdj < 0 ? "Heavy cook load for a multi-kid week" : "Fits your household setup",
      points: familyAdj,
    },
  ];
}

type Reason = { icon: typeof ChefHat; label: string; tone: "good" | "warn" | "bad" };

function buildReasons(days: PlanDay[], healthGoal?: string | null): Reason[] {
  if (!days.length) return [];
  const counts = countPlanNights(days);
  const cookDays = days.filter(d => d.meal_mode === "cook");
  const cookRatio = counts.cook / days.length;
  const cookPct = Math.round(cookRatio * 100);
  const preps = cookDays.map(d => d.prep_time_minutes || 0).filter(p => p > 0);
  const avgPrep = preps.length ? Math.round(preps.reduce((a, b) => a + b, 0) / preps.length) : 0;

  const reasons: Reason[] = [];

  // 1. Cook balance — uses exact shared counts (leftovers separate from convenience)
  const otherParts: string[] = [];
  if (counts.leftovers > 0) otherParts.push(`${counts.leftovers} leftover${counts.leftovers === 1 ? "" : "s"}`);
  if (counts.convenience > 0) otherParts.push(`${counts.convenience} convenience`);
  const otherSuffix = otherParts.length ? `, ${otherParts.join(", ")}` : "";

  if (cookRatio >= 0.4 && cookRatio <= 0.75) {
    reasons.push({ icon: ChefHat, label: `Cook balance is realistic — ${counts.cook} cook night${counts.cook === 1 ? "" : "s"}${otherSuffix}.`, tone: "good" });
  } else if (cookRatio > 0.75) {
    reasons.push({ icon: ChefHat, label: `Cook-heavy week — ${counts.cook} of ${days.length} nights (${cookPct}%) require cooking.`, tone: "warn" });
  } else {
    reasons.push({ icon: ChefHat, label: `Light on cooking — ${counts.cook} cook night${counts.cook === 1 ? "" : "s"}${otherSuffix}.`, tone: "warn" });
  }

  // 2. Prep time
  if (avgPrep === 0) {
    reasons.push({ icon: Clock, label: `No prep time data on cook nights yet.`, tone: "warn" });
  } else if (avgPrep <= 25) {
    reasons.push({ icon: Clock, label: `Quick prep — averaging ${avgPrep} min per cook night.`, tone: "good" });
  } else if (avgPrep <= 40) {
    reasons.push({ icon: Clock, label: `Moderate prep — averaging ${avgPrep} min per cook night.`, tone: "good" });
  } else {
    reasons.push({ icon: Clock, label: `Longer prep — ${avgPrep} min average; some weeknights may feel heavy.`, tone: "bad" });
  }

  // 3. One learning / context / variety reason — pick the most relevant
  const cuisines = cookDays.map(d => d.cuisine_type).filter(Boolean) as string[];
  const uniqueCuisines = new Set(cuisines).size;
  let consecutiveRepeats = 0;
  for (let i = 1; i < days.length; i++) {
    const a = days[i - 1].cuisine_type, b = days[i].cuisine_type;
    if (a && b && a === b) consecutiveRepeats++;
  }
  if (consecutiveRepeats > 0) {
    reasons.push({ icon: Sparkles, label: `Same cuisine on back-to-back nights — variety could be stronger.`, tone: "warn" });
  } else if (cookDays.length >= 4 && uniqueCuisines / cookDays.length >= 0.75) {
    reasons.push({ icon: Sparkles, label: `Strong cuisine variety — ${uniqueCuisines} different cuisines across cook nights.`, tone: "good" });
  } else if (counts.leftovers > 0 && counts.convenience > 0) {
    reasons.push({ icon: Sparkles, label: `Built-in breathing room — ${counts.leftovers} leftover and ${counts.convenience} convenience night${counts.convenience === 1 ? "" : "s"}.`, tone: "good" });
  } else if (avgPrep > 40 && cookRatio > 0.6) {
    reasons.push({ icon: Sparkles, label: `Plan adapts well to your tolerance, but consider one swap if energy dips.`, tone: "warn" });
  } else {
    const goal = healthGoal?.trim() || "Balanced family eating";
    reasons.push({ icon: Sparkles, label: `Aligned with your "${goal}" goal and household setup.`, tone: "good" });
  }

  return reasons;
}

const TONE_CLASSES: Record<Reason["tone"], string> = {
  good: "text-primary",
  warn: "text-accent",
  bad: "text-destructive",
};

const RealityScore = ({ plan, days = [], cookingTimeTolerance, healthGoal, numChildren = 0 }: RealityScoreProps) => {
  const [showFactors, setShowFactors] = useState(false);

  if (plan.reality_score === null) return null;

  const score = plan.reality_score || 0;
  const tier = getScoreTier(score);
  const isLow = score < 60;
  const breakdown = computeBreakdown(days, healthGoal);
  const reasons = buildReasons(days, healthGoal);
  const factorDetails = computeFactorDetails(days, cookingTimeTolerance, healthGoal, numChildren);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card className={`mb-6 ${isLow ? "border-destructive/30 bg-destructive/5" : "border-primary/20 bg-sage-light"}`}>
        <CardContent className="py-4">
          <div className="flex items-start gap-3 mb-3">
            {isLow ? (
              <AlertTriangle className="w-5 h-5 text-destructive mt-0.5 shrink-0" />
            ) : (
              <TrendingUp className="w-5 h-5 text-primary mt-0.5 shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium text-sm text-muted-foreground">Reality score</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs font-bold ${tier.color}`}>{tier.label}</span>
                  <span className="text-lg font-bold text-foreground tabular-nums">{score}</span>
                  <span className="text-xs text-muted-foreground">/100</span>
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full h-2 rounded-full bg-muted/50 overflow-hidden">
                <motion.div
                  className={`h-full rounded-full ${tier.barColor}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${score}%` }}
                  transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                />
              </div>

              <Button
                type="button"
                variant="link"
                onClick={() => setShowFactors((v) => !v)}
                className="mt-2 h-auto min-h-9 px-0 text-[13px] font-medium text-muted-foreground gap-1.5 whitespace-normal justify-start text-left"
                aria-expanded={showFactors}
              >
                <Info className="w-3.5 h-3.5 shrink-0" />
                What factors into this score?
              </Button>

              {/* Expandable factors */}
              <AnimatePresence>
                {showFactors && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 p-3 rounded-lg bg-background/60 border border-border/40 space-y-2">
                      <p className="text-xs font-semibold text-foreground">
                        How this week scored (starts at 75, adjusted by each factor)
                      </p>
                      {factorDetails.map((f) => {
                        const ptsLabel = f.points > 0 ? `+${f.points}` : `${f.points}`;
                        const ptsClass = f.points > 0 ? "text-primary" : f.points < 0 ? "text-destructive" : "text-muted-foreground";
                        return (
                          <div key={f.label} className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-foreground leading-tight">{f.label}</p>
                              <p className="text-[11px] text-muted-foreground leading-snug">{f.desc}</p>
                              <p className="text-[11px] text-foreground/80 mt-0.5">This week: {f.thisWeek}</p>
                            </div>
                            <span className={`text-xs font-semibold tabular-nums shrink-0 ${ptsClass}`}>{ptsLabel}</span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {plan.reality_message && (
                <p className="text-xs text-muted-foreground mt-2 leading-relaxed">
                  {days?.length ? reconcileReuseClaim(plan.reality_message, days.filter(d => d.meal_mode === "cook")) : plan.reality_message}
                </p>
              )}

              {/* Why this score — 3 derived bullets */}
              {reasons.length > 0 && (
                <div className="mt-3 pt-3 border-t border-border/40">
                  <p className="text-sm font-medium text-muted-foreground mb-1.5">Why this score</p>
                  <ul className="space-y-1.5">
                    {reasons.map((r, i) => {
                      const Icon = r.icon;
                      return (
                        <li key={i} className="flex items-start gap-2">
                          <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${TONE_CLASSES[r.tone]}`} />
                          <span className="text-xs text-foreground leading-snug">{r.label}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Breakdown metrics */}
          {breakdown && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-3 pt-3 border-t border-border/40">
              {breakdown.map((metric) => (
                <div key={metric.label} className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-muted/40 flex items-center justify-center shrink-0">
                    <metric.icon className="w-3.5 h-3.5 text-muted-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground leading-tight truncate" title={metric.value}>{metric.value}</p>
                    <p className="text-[10px] text-muted-foreground leading-tight truncate">{metric.label}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
};

export default RealityScore;

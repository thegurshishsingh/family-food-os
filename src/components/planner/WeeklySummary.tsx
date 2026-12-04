import { Card, CardContent } from "@/components/ui/card";
import { Flame, Target, ChefHat, Truck, Utensils } from "lucide-react";
import type { PlanDay } from "./types";
import { roundNutrition } from "@/lib/nutritionFormat";
import { countPlanNights } from "@/lib/nightCounts";
import { resolvePerServingMacros } from "@/lib/nutrition";

interface WeeklySummaryProps {
  days: PlanDay[];
  healthGoal?: string | null;
}

const WeeklySummary = ({ days, healthGoal }: WeeklySummaryProps) => {
  if (days.length === 0) return null;

  const totalCals = days.reduce((s, d) => s + resolvePerServingMacros(d, d.ingredients).calories, 0);
  const avgCals = days.length > 0 ? roundNutrition(totalCals / days.length) ?? 0 : 0;
  const counts = countPlanNights(days);
  const goalLabel = healthGoal?.trim() || "Balanced family eating";

  const stats = [
    { icon: Flame, iconClass: "text-accent", label: "Avg cal / serving", value: avgCals.toLocaleString() },
    { icon: ChefHat, iconClass: "text-primary", label: "Cook nights", value: String(counts.cook) },
    ...(counts.leftovers > 0
      ? [{ icon: Utensils, iconClass: "text-primary", label: "Leftover nights", value: String(counts.leftovers) }]
      : []),
    { icon: Truck, iconClass: "text-accent", label: "Convenience nights", value: String(counts.convenience) },
    { icon: Target, iconClass: "text-primary", label: "Health goal", value: goalLabel },
  ];

  return (
    <div className={`grid grid-cols-2 ${stats.length === 5 ? "md:grid-cols-5" : "md:grid-cols-4"} gap-2 sm:gap-3 mb-6`}>
      {stats.map((stat) => (
        <Card key={stat.label} className="min-w-0">
          <CardContent className="py-3 px-3 sm:px-4 flex items-center gap-2 sm:gap-3">
            <stat.icon className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${stat.iconClass}`} />
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs text-muted-foreground truncate">{stat.label}</p>
              <p className="font-semibold text-sm sm:text-base text-foreground truncate" title={stat.value}>{stat.value}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};

export default WeeklySummary;

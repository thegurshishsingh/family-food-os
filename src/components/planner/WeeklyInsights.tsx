import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { motion, AnimatePresence } from "framer-motion";
import { Lightbulb, ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { addDaysToDateString, getLocalDateString } from "@/lib/weekDates";
import { buildInsights, insightsFooter, type Insight, type InsightDinner } from "@/lib/weeklyInsights";

interface WeeklyInsightsProps {
  householdId: string;
}

const WeeklyInsights = ({ householdId }: WeeklyInsightsProps) => {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [weeks, setWeeks] = useState(0);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    generateInsights();
  }, [householdId]);

  const generateInsights = async () => {
    try {
      // Only dinners the family logged in the last 28 days, never what the plan scheduled.
      const today = getLocalDateString();
      const { data, error } = await supabase
        .from("logged_dinners")
        .select("plan_date, outcome, effort_level, tags")
        .eq("household_id", householdId)
        .gte("plan_date", addDaysToDateString(today, -28))
        .lte("plan_date", today)
        .order("plan_date", { ascending: false });
      if (error) throw error;
      const summary = buildInsights((data ?? []) as InsightDinner[], today);
      setInsights(summary.insights);
      setWeeks(summary.weeks);
    } catch (err) {
      console.error("Failed to generate insights:", err);
    } finally {
      setLoading(false);
    }
  };

  if (loading || insights.length === 0) return null;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2 }}
        className="mb-6"
      >
        <CollapsibleTrigger className="flex items-center gap-2 w-full text-left group py-2">
          <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Lightbulb className="w-3.5 h-3.5 text-primary" />
          </div>
          <span className="text-sm font-medium text-foreground">
            What we've learned
          </span>
          <span className="text-[11px] text-muted-foreground/50 ml-1">
            {insights.length} insight{insights.length !== 1 ? "s" : ""}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-muted-foreground/40 ml-auto transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        </CollapsibleTrigger>

        <AnimatePresence>
          {open && (
            <CollapsibleContent forceMount>
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25 }}
                className="overflow-hidden"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                  {insights.map((insight, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.05 * i }}
                      className={`flex items-start gap-2.5 px-3.5 py-3 rounded-xl border transition-colors ${
                        insight.confidence === "high"
                          ? "border-primary/15 bg-primary/[0.03]"
                          : "border-border/40 bg-card/50"
                      }`}
                    >
                      <span className="text-base mt-0.5 shrink-0">{insight.emoji}</span>
                      <p className="text-[13px] text-foreground/80 leading-snug">
                        {insight.text}
                      </p>
                    </motion.div>
                  ))}
                </div>
                <p className="text-[10px] text-muted-foreground/40 mt-2 ml-1">
                  {insightsFooter(weeks)}
                </p>
              </motion.div>
            </CollapsibleContent>
          )}
        </AnimatePresence>
      </motion.div>
    </Collapsible>
  );
};

export default WeeklyInsights;

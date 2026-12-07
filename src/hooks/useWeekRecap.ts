import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { addDaysToDateString, getLocalDateString } from "@/lib/weekDates";
import { buildWeekRecap, getRecapWeekStart, type WeekRecap } from "@/lib/weekRecap";

export function useWeekRecap(householdId: string | undefined, refreshKey: unknown) {
  const weekStart = getRecapWeekStart(getLocalDateString());
  const [data, setData] = useState<{ key: string; recap: WeekRecap; nextWeekReady: boolean } | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const key = householdId && weekStart ? `week-recap:${householdId}:${weekStart}` : null;
  let storedDismissed = false;
  try { storedDismissed = !!key && localStorage.getItem(key) === "dismissed"; } catch {}
  useEffect(() => {
    if (!householdId || !weekStart || !key) return;
    let cancelled = false;
    void (async () => {
      const { data: plans, error } = await supabase.from("weekly_plans")
        .select("week_start, created_at, plan_days(id, day_of_week, meal_name, meal_mode, was_swapped)")
        .eq("household_id", householdId).lte("week_start", weekStart)
        .order("week_start", { ascending: false }).order("created_at", { ascending: false });
      if (error || !plans) return;
      const weeks = [...new Map(plans.slice().reverse().map(p => [p.week_start, p])).values()]
        .sort((a, b) => b.week_start.localeCompare(a.week_start)).slice(0, 3);
      if (!weeks.some(w => w.week_start === weekStart)) { if (!cancelled) setData(null); return; }
      const ids = weeks.flatMap(w => w.plan_days.map(d => d.id));
      const [logs, checkins, ratings, next] = await Promise.all([
        supabase.from("logged_dinners").select("plan_date, plan_day_id, outcome, tags").eq("household_id", householdId).gte("plan_date", weeks[weeks.length - 1].week_start).lte("plan_date", addDaysToDateString(weekStart, 6)),
        supabase.from("evening_checkins").select("plan_date, plan_day_id, outcome, tags").eq("household_id", householdId).in("plan_day_id", ids).order("created_at"),
        supabase.from("meal_feedback").select("plan_day_id, feedback").eq("household_id", householdId).in("plan_day_id", ids),
        supabase.from("weekly_plans").select("id").eq("household_id", householdId).eq("week_start", addDaysToDateString(weekStart, 7)).limit(1),
      ]);
      if (cancelled || logs.error || checkins.error || ratings.error || next.error) return;
      const recap = buildWeekRecap(weekStart, weeks, logs.data ?? [], checkins.data ?? [], ratings.data ?? [], getLocalDateString());
      if (recap) setData({ key, recap, nextWeekReady: !!next.data?.length });
    })();
    return () => { cancelled = true; };
  }, [householdId, weekStart, key, refreshKey]);
  return {
    recap: data?.key === key && dismissedKey !== key && !storedDismissed ? data : null,
    weekStart,
    dismiss: () => { if (!key) return; setDismissedKey(key); try { localStorage.setItem(key, "dismissed"); } catch {} },
  };
}
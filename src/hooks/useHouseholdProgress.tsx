import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { computeMomentum, type CheckInRecord, type MomentumStats } from "@/lib/gamification";

/**
 * Loads every check-in for a household and derives streak and freeze stats.
 * Persists freeze state server-side on public.households (never localStorage).
 */
export function useHouseholdProgress(householdId?: string, refreshKey?: unknown) {
  const [records, setRecords] = useState<CheckInRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!householdId) {
      setRecords([]);
      setLoading(false);
      return;
    }
    const [{ data: ciData }, { data: hhData }] = await Promise.all([
      supabase
        .from("evening_checkins")
        .select("created_at, plan_date, outcome")
        .eq("household_id", householdId)
        .order("created_at", { ascending: false }),
      supabase
        .from("households")
        .select("streak_freezes_available, streak_freezes_used, streak_last_freeze_date")
        .eq("id", householdId)
        .maybeSingle(),
    ]);
    const nextRecords = (ciData as CheckInRecord[]) ?? [];
    setRecords(nextRecords);
    setLoading(false);

    // Sync server-side freeze columns on households if state changed.
    if (hhData) {
      const computed = computeMomentum(nextRecords).streak;
      if (
        hhData.streak_freezes_available !== computed.freezesAvailable ||
        hhData.streak_freezes_used !== computed.freezesUsedTotal ||
        (hhData.streak_last_freeze_date ?? null) !== computed.lastFreezeDate
      ) {
        void supabase
          .from("households")
          .update({
            streak_freezes_available: computed.freezesAvailable,
            streak_freezes_used: computed.freezesUsedTotal,
            streak_last_freeze_date: computed.lastFreezeDate,
          })
          .eq("id", householdId);
      }
    }
  }, [householdId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const stats = (weekLogged = 0, weekTotal = 7): MomentumStats =>
    computeMomentum(records, { weekLogged, weekTotal });

  return { records, loading, reload: load, stats };
}

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { findHousehold } from "@/lib/householdLoad";

export type Household = {
  id: string;
  owner_id: string;
  name: string;
  num_adults: number;
  num_children: number;
  child_age_bands: string[];
  streak_freezes_available?: number;
  streak_freezes_used?: number;
  streak_last_freeze_date?: string | null;
};

export type HouseholdPreferences = {
  id: string;
  household_id: string;
  cuisines_liked: string[];
  cuisines_disliked: string[];
  dietary_preferences: string[];
  allergies: string[];
  foods_to_avoid: string[];
  weekly_grocery_budget: number | null;
  cooking_time_tolerance: string;
  preferred_takeout_frequency: number;
  grocery_store: string | null;
  delivery_preference: string;
  health_goal: string;
  plan_preference: string | null;
};

export const useHousehold = () => {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const currentUserId = useRef(userId);
  currentUserId.current = userId;
  const requestId = useRef(0);
  const [household, setHousehold] = useState<Household | null>(null);
  const [preferences, setPreferences] = useState<HouseholdPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (authLoading) return;
    const request = ++requestId.current;
    if (!userId) {
      setHousehold(null);
      setPreferences(null);
      setLoading(false);
      setLoadedUserId(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const hh = await findHousehold(userId);
      const prefsResult = hh ? await supabase.from("household_preferences").select("*")
        .eq("household_id", hh.id).maybeSingle() : { data: null, error: null };
      if (prefsResult.error) throw new Error("We couldn't load your household preferences. Please try again.");
      if (request !== requestId.current || currentUserId.current !== userId) return;
      setHousehold(hh as Household | null);
      setPreferences(prefsResult.data as HouseholdPreferences | null);
    } catch (err) {
      if (request !== requestId.current || currentUserId.current !== userId) return;
      setError(err instanceof Error ? err.message : "We couldn't load your household. Please try again.");
    } finally {
      if (request === requestId.current && currentUserId.current === userId) {
        setLoadedUserId(userId);
        setLoading(false);
      }
    }
  }, [userId, authLoading]);

  useEffect(() => {
    void load();
    return () => { requestId.current += 1; };
  }, [load]);

  const loadedForCurrentUser = loadedUserId === userId;
  return {
    household: loadedForCurrentUser ? household : null,
    preferences: loadedForCurrentUser ? preferences : null,
    loading: authLoading || loading || !loadedForCurrentUser,
    error: loadedForCurrentUser ? error : null,
    refresh: load,
  };
};

import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { getBrowserTimezone } from "@/lib/push";

/** Refresh only this device, without prompting or creating a subscription. */
export function usePushTimezoneSync() {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!userId || !("serviceWorker" in navigator)) return;
    let inFlight = false;
    let cancelled = false;

    const sync = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = await registration?.pushManager?.getSubscription();
        if (!subscription || cancelled) return;
        const timezone = getBrowserTimezone();
        const { error } = await supabase.from("push_subscriptions")
          .update({ timezone })
          .eq("user_id", userId)
          .eq("endpoint", subscription.endpoint)
          .neq("timezone", timezone);
        if (error) console.warn("[push] timezone refresh failed", error);
      } catch (error) {
        console.warn("[push] timezone refresh failed", error);
      } finally {
        inFlight = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    void sync();
    window.addEventListener("pageshow", sync);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);
}
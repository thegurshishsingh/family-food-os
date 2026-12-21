import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getBillingAccess, isGiftActive, trialDaysLeft } from "@/lib/billing";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { fetchIsCurrentUserAdmin } from "@/lib/currentUserAdmin";
import { refreshUntilSubscribed } from "@/lib/billingRefresh";

export function useBilling() {
  const { user, loading: authLoading } = useAuth();
  const environment = getStripeEnvironment();

  const query = useQuery({
    queryKey: ["billing", user?.id, environment],
    enabled: !!user,
    queryFn: async () => {
      if (!user) throw new Error("Sign in required");
      // Own rows only: the profile, the role rows and the subscription are each readable by their owner.
      const [profileResult, isAdmin, subscriptionResult, giftResult] = await Promise.all([
        supabase.from("profiles").select("is_study_family").eq("user_id", user.id).maybeSingle(),
        fetchIsCurrentUserAdmin(user.id),
        supabase.from("subscriptions")
          .select("*")
          .eq("user_id", user.id)
          .eq("environment", environment)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        // The caller's own gift only: who it is from and when it ends.
        supabase.rpc("get_my_gift_access", { check_env: environment }),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (giftResult.error) throw giftResult.error;
      const giftRow = giftResult.data?.[0];
      if (subscriptionResult.error) throw subscriptionResult.error;
      return {
        isStudyFamily: profileResult.data?.is_study_family ?? false,
        isAdmin,
        subscription: subscriptionResult.data,
        gift: giftRow ? { fromName: giftRow.from_name, endsAt: giftRow.access_ends_at } : null,
      };
    },
  });

  const isStudyFamily = query.data?.isStudyFamily ?? false;
  const isAdmin = query.data?.isAdmin ?? false;
  const subscription = query.data?.subscription ?? null;
  const storedGift = query.data?.gift ?? null;
  const gift = storedGift && isGiftActive(storedGift.endsAt) ? storedGift : null;
  const access = getBillingAccess({
    giftEndsAt: gift?.endsAt,
    isStudyFamily,
    isAdmin,
    status: subscription?.status,
    pastDueSince: subscription?.past_due_since,
  });

  // A family that will need the card form gets Stripe's script loaded now, not on the tap.
  const willNeedCheckout = query.isSuccess && !access.allowed;
  useEffect(() => {
    if (!willNeedCheckout) return;
    try {
      getStripe().catch(() => undefined);
    } catch {
      // Payments not configured for this build: the checkout itself reports it.
    }
  }, [willNeedCheckout]);

  return {
    loading: authLoading || (!!user && query.isLoading),
    error: query.error,
    isStudyFamily,
    isAdmin,
    subscription,
    gift,
    access,
    trialDaysLeft: trialDaysLeft(subscription?.trial_end),
    refresh: query.refetch,
  };
}

/**
 * After checkout returns to the planner, re-reads billing until the new subscription shows up
 * (the webhook can land a moment after the redirect).
 */
export function useRefreshBillingAfterCheckout(
  checkoutSucceeded: boolean,
  refresh: () => Promise<{ data?: { subscription: unknown } | null }>,
  options: { intervalMs?: number; timeoutMs?: number } = {},
) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const { intervalMs, timeoutMs } = options;
  useEffect(() => {
    if (!checkoutSucceeded) return;
    let cancelled = false;
    void refreshUntilSubscribed(
      async () => (await refreshRef.current()).data?.subscription ?? null,
      { intervalMs, timeoutMs, isCancelled: () => cancelled },
    );
    return () => { cancelled = true; };
  }, [checkoutSucceeded, intervalMs, timeoutMs]);
}

import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getBillingAccess, trialDaysLeft } from "@/lib/billing";
import { getStripeEnvironment } from "@/lib/stripe";

export function useBilling() {
  const { user, loading: authLoading } = useAuth();
  const environment = getStripeEnvironment();

  const query = useQuery({
    queryKey: ["billing", user?.id, environment],
    enabled: !!user,
    queryFn: async () => {
      if (!user) throw new Error("Sign in required");
      const [profileResult, adminResult, subscriptionResult] = await Promise.all([
        supabase.from("profiles").select("is_study_family").eq("user_id", user.id).maybeSingle(),
        supabase.rpc("has_role", { _user_id: user.id, _role: "admin" }),
        supabase.from("subscriptions")
          .select("*")
          .eq("user_id", user.id)
          .eq("environment", environment)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (adminResult.error) throw adminResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;
      return {
        isStudyFamily: profileResult.data?.is_study_family ?? false,
        isAdmin: adminResult.data === true,
        subscription: subscriptionResult.data,
      };
    },
  });

  const isStudyFamily = query.data?.isStudyFamily ?? false;
  const isAdmin = query.data?.isAdmin ?? false;
  const subscription = query.data?.subscription ?? null;
  const access = getBillingAccess({
    isStudyFamily,
    isAdmin,
    status: subscription?.status,
    pastDueSince: subscription?.past_due_since,
  });

  return {
    loading: authLoading || (!!user && query.isLoading),
    error: query.error,
    isStudyFamily,
    isAdmin,
    subscription,
    access,
    trialDaysLeft: trialDaysLeft(subscription?.trial_end),
    refresh: query.refetch,
  };
}

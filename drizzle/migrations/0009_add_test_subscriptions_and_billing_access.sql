CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  stripe_customer_id text NOT NULL,
  stripe_subscription_id text NOT NULL UNIQUE,
  product_id text NOT NULL,
  price_id text NOT NULL,
  status text NOT NULL DEFAULT 'trialing',
  trial_end timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  past_due_since timestamptz,
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'live')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX idx_subscriptions_user_environment ON public.subscriptions(user_id, environment, created_at DESC);
CREATE INDEX idx_subscriptions_stripe_id ON public.subscriptions(stripe_subscription_id);

GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own subscription"
  ON public.subscriptions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Service role can manage subscriptions"
  ON public.subscriptions FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.has_billing_access(
  user_uuid uuid,
  check_env text DEFAULT 'sandbox'
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE((
      SELECT p.is_study_family
      FROM public.profiles p
      WHERE p.user_id = user_uuid
    ), false)
    OR public.has_role(user_uuid, 'admin')
    OR EXISTS (
      SELECT 1
      FROM public.subscriptions s
      WHERE s.user_id = user_uuid
        AND s.environment = check_env
        AND (
          s.status IN ('trialing', 'active')
          OR (
            s.status = 'past_due'
            AND s.past_due_since IS NOT NULL
            AND s.past_due_since >= now() - interval '7 days'
          )
        )
    );
$$;

REVOKE EXECUTE ON FUNCTION public.has_billing_access(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_billing_access(uuid, text) TO authenticated, service_role;
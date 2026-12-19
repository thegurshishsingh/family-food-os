CREATE TABLE public.gift_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  environment text NOT NULL CHECK (environment IN ('sandbox', 'live')),
  package_id text NOT NULL,
  months integer NOT NULL CHECK (months IN (3, 6, 12)),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  buyer_name text NOT NULL,
  buyer_email text,
  recipient_name text NOT NULL,
  recipient_email text NOT NULL,
  message text,
  deliver_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'delivered', 'redeemed', 'refunded')),
  code text UNIQUE,
  stripe_checkout_session_id text UNIQUE,
  stripe_payment_intent_id text,
  recipient_emailed_at timestamptz,
  buyer_emailed_at timestamptz,
  redeemed_by uuid,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gift_purchases_due_idx ON public.gift_purchases (environment, status, deliver_at);
CREATE INDEX gift_purchases_redeemed_by_idx ON public.gift_purchases (redeemed_by);
GRANT ALL ON public.gift_purchases TO service_role;
ALTER TABLE public.gift_purchases ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.gift_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  environment text NOT NULL CHECK (environment IN ('sandbox', 'live')),
  gift_id uuid NOT NULL UNIQUE REFERENCES public.gift_purchases(id),
  access_starts_at timestamptz NOT NULL,
  access_ends_at timestamptz NOT NULL,
  ending_reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gift_redemptions_user_idx ON public.gift_redemptions (user_id, environment, access_ends_at DESC);
CREATE INDEX gift_redemptions_ending_idx ON public.gift_redemptions (environment, access_ends_at) WHERE ending_reminder_sent_at IS NULL;
GRANT SELECT ON public.gift_redemptions TO authenticated;
GRANT ALL ON public.gift_redemptions TO service_role;
ALTER TABLE public.gift_redemptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Families can view their own gift redemptions"
  ON public.gift_redemptions FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

-- Redeems a gift code for one account, atomically. Service role only.
CREATE OR REPLACE FUNCTION public.claim_gift_redemption(p_code text, p_user_id uuid, p_environment text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gift public.gift_purchases%ROWTYPE;
  v_previous_end timestamptz;
  v_start timestamptz;
  v_end timestamptz;
BEGIN
  IF p_code IS NULL OR p_user_id IS NULL OR p_environment IS NULL OR p_environment NOT IN ('sandbox', 'live') THEN
    RETURN jsonb_build_object('status', 'not_redeemable');
  END IF;
  -- One redemption at a time per account, so two gifts redeemed together still stack.
  PERFORM pg_advisory_xact_lock(hashtextextended('gift-redeem:' || p_user_id::text, 0));
  SELECT * INTO v_gift FROM public.gift_purchases
    WHERE code = upper(trim(p_code)) AND environment = p_environment
    FOR UPDATE;
  IF NOT FOUND OR v_gift.status NOT IN ('paid', 'delivered') THEN
    RETURN jsonb_build_object('status', 'not_redeemable');
  END IF;
  SELECT max(access_ends_at) INTO v_previous_end FROM public.gift_redemptions
    WHERE user_id = p_user_id AND environment = p_environment AND access_ends_at > now();
  v_start := COALESCE(v_previous_end, now());
  v_end := v_start + make_interval(months => v_gift.months);
  INSERT INTO public.gift_redemptions (user_id, environment, gift_id, access_starts_at, access_ends_at)
    VALUES (p_user_id, p_environment, v_gift.id, v_start, v_end);
  UPDATE public.gift_purchases
    SET status = 'redeemed', redeemed_by = p_user_id, redeemed_at = now()
    WHERE id = v_gift.id;
  RETURN jsonb_build_object(
    'status', 'redeemed',
    'gift_id', v_gift.id,
    'months', v_gift.months,
    'from_name', v_gift.buyer_name,
    'access_starts_at', v_start,
    'access_ends_at', v_end
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_gift_redemption(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_gift_redemption(text, uuid, text) TO service_role;

-- The signed-in family's own active gift: who it is from and when access ends.
CREATE OR REPLACE FUNCTION public.get_my_gift_access(check_env text)
RETURNS TABLE (from_name text, access_ends_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT g.buyer_name, r.access_ends_at
  FROM public.gift_redemptions r
  JOIN public.gift_purchases g ON g.id = r.gift_id
  WHERE r.user_id = (select auth.uid())
    AND r.environment = check_env
    AND r.access_ends_at > now()
  ORDER BY r.access_ends_at DESC
  LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.get_my_gift_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_gift_access(text) TO authenticated, service_role;

-- Same rules as before, plus: an unexpired gift counts as access.
CREATE OR REPLACE FUNCTION public.has_billing_access(user_uuid uuid, check_env text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    check_env IN ('sandbox', 'live')
    AND (
      (select auth.role()) = 'service_role'
      OR user_uuid = (select auth.uid())
    )
    AND (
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
      )
      OR EXISTS (
        SELECT 1
        FROM public.gift_redemptions r
        WHERE r.user_id = user_uuid
          AND r.environment = check_env
          AND r.access_ends_at > now()
      )
    );
$function$;
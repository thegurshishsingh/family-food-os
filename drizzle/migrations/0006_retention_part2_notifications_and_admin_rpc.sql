ALTER TABLE public.push_subscriptions
  ALTER COLUMN dinner_reveal_time SET DEFAULT '16:30:00'::time without time zone,
  ALTER COLUMN evening_checkin_time SET DEFAULT '20:00:00'::time without time zone;

UPDATE public.push_subscriptions
SET dinner_reveal_time = '16:30:00'::time without time zone
WHERE dinner_reveal_time = '13:00:00'::time without time zone;

UPDATE public.push_subscriptions
SET evening_checkin_time = '20:00:00'::time without time zone
WHERE evening_checkin_time = '19:30:00'::time without time zone;

CREATE OR REPLACE FUNCTION public.get_admin_retention_data()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'households', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'household_id', h.id,
          'owner_id', h.owner_id,
          'household_name', h.name,
          'display_name', p.display_name,
          'is_study_family', COALESCE(p.is_study_family, false),
          'account_created_at', COALESCE(u.created_at, p.created_at, h.created_at),
          'timezone', COALESCE(tz.timezone, 'UTC')
        )
        ORDER BY h.created_at DESC
      )
      FROM public.households h
      LEFT JOIN public.profiles p ON p.user_id = h.owner_id
      LEFT JOIN auth.users u ON u.id = h.owner_id
      LEFT JOIN LATERAL (
        SELECT ps.timezone
        FROM public.push_subscriptions ps
        WHERE ps.user_id = h.owner_id
          AND ps.timezone IS NOT NULL
          AND ps.timezone <> ''
        ORDER BY ps.updated_at DESC
        LIMIT 1
      ) tz ON true
    ), '[]'::jsonb),
    'checkins', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'household_id', ec.household_id,
          'plan_date', ec.plan_date,
          'created_at', ec.created_at
        )
      )
      FROM public.evening_checkins ec
    ), '[]'::jsonb),
    'reshuffles', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'household_id', cm.household_id,
          'created_at', cm.created_at
        )
      )
      FROM public.carried_meals cm
    ), '[]'::jsonb),
    'weekly_plans', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'household_id', wp.household_id,
          'week_start', wp.week_start,
          'created_at', wp.created_at
        )
      )
      FROM public.weekly_plans wp
    ), '[]'::jsonb),
    'first_plan_events', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', ae.user_id,
          'created_at', ae.created_at
        )
      )
      FROM public.analytics_events ae
      WHERE ae.event_name = 'first_plan_created'
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_admin_retention_data() TO authenticated;

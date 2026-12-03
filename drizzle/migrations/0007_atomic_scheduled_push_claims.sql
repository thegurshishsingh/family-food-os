CREATE TABLE public.scheduled_push_claims (
  event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  slot text NOT NULL CHECK (slot IN ('dinner_reveal', 'evening_checkin', 'weekly_plan_ready')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (household_id, local_date, slot)
);
GRANT ALL ON public.scheduled_push_claims TO service_role;
ALTER TABLE public.scheduled_push_claims ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_scheduled_push(p_user_id uuid, p_local_date date, p_slot text, p_timezone text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_household uuid;
  v_event uuid;
  v_count integer;
BEGIN
  IF p_slot IS NULL OR p_slot NOT IN ('dinner_reveal', 'evening_checkin', 'weekly_plan_ready') OR p_local_date IS NULL OR p_timezone IS NULL THEN
    RAISE EXCEPTION 'Invalid reminder reservation';
  END IF;
  IF p_local_date <> (now() AT TIME ZONE p_timezone)::date THEN
    RAISE EXCEPTION 'Reminder date must be today in the household timezone';
  END IF;
  SELECT id INTO v_household FROM public.households WHERE owner_id = p_user_id ORDER BY created_at LIMIT 1;
  IF v_household IS NULL THEN RETURN NULL; END IF;
  -- Lock across all slots and dates for a household, including overlapping cron calls.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_household::text, 0));
  IF EXISTS (SELECT 1 FROM public.scheduled_push_claims WHERE household_id = v_household AND local_date = p_local_date AND slot = p_slot)
     OR EXISTS (SELECT 1 FROM public.push_notification_events WHERE user_id = p_user_id AND event_type = 'delivered' AND category = p_slot AND (occurred_at AT TIME ZONE p_timezone)::date = p_local_date) THEN
    RETURN NULL;
  END IF;
  SELECT count(*) INTO v_count FROM public.scheduled_push_claims WHERE household_id = v_household AND local_date = p_local_date;
  v_count := v_count + (SELECT count(DISTINCT e.event_id) FROM public.push_notification_events e
    WHERE e.user_id = p_user_id AND e.event_type = 'delivered' AND (e.occurred_at AT TIME ZONE p_timezone)::date = p_local_date
    AND NOT EXISTS (SELECT 1 FROM public.scheduled_push_claims c WHERE c.event_id = e.event_id));
  IF v_count >= 2 THEN RETURN NULL; END IF;
  INSERT INTO public.scheduled_push_claims(household_id, local_date, slot) VALUES (v_household, p_local_date, p_slot) RETURNING event_id INTO v_event;
  RETURN v_event;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_scheduled_push(uuid, date, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_scheduled_push(uuid, date, text, text) TO service_role;
COMMENT ON TABLE public.scheduled_push_claims IS 'At-most-once reminder attempts. Keep reservations after uncertain or failed sends to avoid duplicate household notifications.';
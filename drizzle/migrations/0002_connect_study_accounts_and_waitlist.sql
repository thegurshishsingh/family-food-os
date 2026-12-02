ALTER TABLE public.profiles
  ADD COLUMN is_study_family boolean NOT NULL DEFAULT false;

ALTER TABLE public.study_signups
  ADD COLUMN user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN status text NOT NULL DEFAULT 'joined';

ALTER TABLE public.study_signups
  ADD CONSTRAINT study_signups_status_check CHECK (status IN ('joined', 'waitlist'));

-- Clients may edit their ordinary profile fields, but never their study flag.
REVOKE INSERT, UPDATE ON public.profiles FROM authenticated;
GRANT INSERT (user_id, display_name, avatar_url, home_screen_setup_dismissed, home_screen_setup_dismissed_at)
  ON public.profiles TO authenticated;
GRANT UPDATE (display_name, avatar_url, home_screen_setup_dismissed, home_screen_setup_dismissed_at)
  ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_name text;
BEGIN
  v_name := NULLIF(TRIM(COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    NEW.raw_user_meta_data->>'first_name',
    ''
  )), '');

  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, v_name);

  IF NEW.email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.study_signups
    WHERE lower(email) = lower(NEW.email) AND status = 'joined'
  ) THEN
    UPDATE public.profiles SET is_study_family = true WHERE user_id = NEW.id;
    UPDATE public.study_signups SET user_id = NEW.id
    WHERE lower(email) = lower(NEW.email) AND status = 'joined';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.link_existing_study_signup(p_email text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  SELECT id INTO v_user_id FROM auth.users
  WHERE lower(email) = lower(btrim(p_email))
  LIMIT 1;

  IF v_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.study_signups
    WHERE lower(email) = lower(btrim(p_email)) AND status = 'joined'
  ) THEN
    UPDATE public.profiles SET is_study_family = true WHERE user_id = v_user_id;
    UPDATE public.study_signups SET user_id = v_user_id
    WHERE lower(email) = lower(btrim(p_email)) AND status = 'joined';
  END IF;

  RETURN v_user_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.link_existing_study_signup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_existing_study_signup(text) TO service_role;

CREATE OR REPLACE FUNCTION public.assign_study_signup_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Serialize founding-study admissions so concurrent requests cannot exceed 15.
  PERFORM pg_advisory_xact_lock(741515);
  IF (SELECT count(*) FROM public.study_signups WHERE status = 'joined') >= 15 THEN
    NEW.status := 'waitlist';
  ELSE
    NEW.status := 'joined';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER assign_study_signup_status_trigger
BEFORE INSERT ON public.study_signups
FOR EACH ROW EXECUTE FUNCTION public.assign_study_signup_status();

CREATE OR REPLACE FUNCTION public.get_study_signup_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'capacity', 15,
    'joined_count', (SELECT count(*) FROM public.study_signups WHERE status = 'joined'),
    'is_full', (SELECT count(*) FROM public.study_signups WHERE status = 'joined') >= 15
  );
$function$;

REVOKE ALL ON FUNCTION public.get_study_signup_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_signup_status() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_study_signups()
RETURNS TABLE (
  id uuid,
  name text,
  email text,
  household_type text,
  current_planning_tool text,
  consent boolean,
  created_at timestamptz,
  status text,
  user_id uuid,
  account_created boolean,
  has_first_plan boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    s.id, s.name, s.email, s.household_type, s.current_planning_tool,
    s.consent, s.created_at, s.status, s.user_id,
    (s.user_id IS NOT NULL) AS account_created,
    EXISTS (
      SELECT 1 FROM public.households h
      JOIN public.weekly_plans wp ON wp.household_id = h.id
      WHERE h.owner_id = s.user_id
    ) AS has_first_plan
  FROM public.study_signups s
  WHERE public.has_role(auth.uid(), 'admin')
  ORDER BY s.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_study_signups() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_study_signups() TO authenticated, service_role;

-- Link existing joined signups whose accounts already exist.
UPDATE public.study_signups s
SET user_id = u.id
FROM auth.users u
WHERE lower(s.email) = lower(u.email) AND s.status = 'joined';

UPDATE public.profiles p
SET is_study_family = true
WHERE EXISTS (
  SELECT 1 FROM public.study_signups s
  WHERE s.user_id = p.user_id AND s.status = 'joined'
);
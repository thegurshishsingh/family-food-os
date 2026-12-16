DROP FUNCTION public.has_billing_access(uuid, text);

CREATE FUNCTION public.has_billing_access(
  user_uuid uuid,
  check_env text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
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
    );
$$;

REVOKE EXECUTE ON FUNCTION public.has_billing_access(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_billing_access(uuid, text) TO authenticated, service_role;
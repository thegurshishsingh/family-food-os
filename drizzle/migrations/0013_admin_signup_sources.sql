CREATE OR REPLACE FUNCTION public.get_admin_signup_sources()
RETURNS TABLE(source text, medium text, campaign text, signups bigint, latest_signup timestamptz)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(NULLIF(ae.properties->>'utm_source', ''), 'Direct or untagged') AS source,
    COALESCE(NULLIF(ae.properties->>'utm_medium', ''), '-') AS medium,
    COALESCE(NULLIF(ae.properties->>'utm_campaign', ''), '-') AS campaign,
    count(DISTINCT ae.user_id) AS signups,
    max(ae.created_at) AS latest_signup
  FROM public.analytics_events ae
  WHERE ae.event_name = 'account_created'
  GROUP BY 1, 2, 3
  ORDER BY 4 DESC, 1;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_signup_sources() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_signup_sources() TO authenticated;
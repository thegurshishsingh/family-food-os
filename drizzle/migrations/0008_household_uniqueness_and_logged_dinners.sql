ALTER TABLE public.households ADD CONSTRAINT households_owner_id_key UNIQUE (owner_id);
CREATE VIEW public.logged_dinners WITH (security_invoker = true) AS
WITH records AS (
 SELECT ec.id, ec.plan_day_id, ec.household_id, ec.tags, ec.effort_level, ec.created_at, ec.outcome,
 COALESCE(ec.plan_date, wp.week_start + pd.day_of_week) AS plan_date, 0 AS priority
 FROM public.evening_checkins ec
 LEFT JOIN public.plan_days pd ON pd.id=ec.plan_day_id
 LEFT JOIN public.weekly_plans wp ON wp.id=pd.plan_id
 UNION ALL
 SELECT mf.id, mf.plan_day_id, mf.household_id, ARRAY['rated_dinner']::text[], NULL::text, mf.created_at, 'cooked'::text,
 wp.week_start + pd.day_of_week, 1
 FROM public.meal_feedback mf
 JOIN public.plan_days pd ON pd.id=mf.plan_day_id
 JOIN public.weekly_plans wp ON wp.id=pd.plan_id
 WHERE wp.household_id=mf.household_id
)
SELECT DISTINCT ON (household_id, COALESCE(plan_date::text, plan_day_id::text))
 id, plan_day_id, household_id, tags, effort_level, created_at, outcome, plan_date
FROM records ORDER BY household_id, COALESCE(plan_date::text, plan_day_id::text), priority, created_at DESC;
GRANT SELECT ON public.logged_dinners TO authenticated, service_role;
DO $repair$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.claim_scheduled_push(uuid,date,text,text)'::regprocedure) INTO definition;
 definition := replace(definition, 'ORDER BY created_at LIMIT 1', 'ORDER BY created_at DESC LIMIT 1');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.get_admin_retention_data()'::regprocedure) INTO definition;
 definition := replace(definition, 'FROM public.evening_checkins ec', 'FROM public.logged_dinners ec');
 EXECUTE definition;
END;
$repair$;
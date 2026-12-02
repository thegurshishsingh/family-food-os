ALTER TABLE public.households
  ADD COLUMN IF NOT EXISTS streak_freezes_available integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS streak_freezes_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS streak_last_freeze_date date;

ALTER TABLE public.evening_checkins
  ADD COLUMN IF NOT EXISTS plan_date date;

UPDATE public.evening_checkins ec
SET plan_date = (wp.week_start + pd.day_of_week)
FROM public.plan_days pd
JOIN public.weekly_plans wp ON wp.id = pd.plan_id
WHERE ec.plan_day_id = pd.id
  AND ec.plan_date IS NULL;

CREATE TABLE IF NOT EXISTS public.carried_meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  source_plan_id uuid REFERENCES public.weekly_plans(id) ON DELETE SET NULL,
  meal_name text NOT NULL,
  meal_description text,
  cuisine_type text,
  prep_time_minutes integer,
  calories integer,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  fiber_g numeric,
  ingredients jsonb,
  instructions text[],
  notes text,
  used_in_plan_id uuid REFERENCES public.weekly_plans(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.carried_meals TO authenticated;
GRANT ALL ON public.carried_meals TO service_role;

ALTER TABLE public.carried_meals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own carried meals"
  ON public.carried_meals
  FOR SELECT
  TO authenticated
  USING (
    household_id IN (
      SELECT id FROM public.households WHERE owner_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert own carried meals"
  ON public.carried_meals
  FOR INSERT
  TO authenticated
  WITH CHECK (
    household_id IN (
      SELECT id FROM public.households WHERE owner_id = auth.uid()
    )
  );

CREATE POLICY "Users can update own carried meals"
  ON public.carried_meals
  FOR UPDATE
  TO authenticated
  USING (
    household_id IN (
      SELECT id FROM public.households WHERE owner_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete own carried meals"
  ON public.carried_meals
  FOR DELETE
  TO authenticated
  USING (
    household_id IN (
      SELECT id FROM public.households WHERE owner_id = auth.uid()
    )
  );

CREATE INDEX IF NOT EXISTS idx_carried_meals_household_unused
  ON public.carried_meals (household_id, created_at)
  WHERE used_in_plan_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_evening_checkins_household_plan_date
  ON public.evening_checkins (household_id, plan_date);
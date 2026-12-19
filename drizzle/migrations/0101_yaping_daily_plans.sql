-- Ежедневный план сценариев Яппинга (3-5 карточек на день с темами, хуками, таймингами и отметкой «Снято»).
-- Доступ только через service_role в серверных функциях кабинета (строго по user_id).
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.yaping_daily_plans (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_date date NOT NULL,
  cards jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plan_date)
);

CREATE INDEX IF NOT EXISTS yaping_daily_plans_user_updated_idx
  ON public.yaping_daily_plans (user_id, updated_at DESC);

ALTER TABLE public.yaping_daily_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.yaping_daily_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.yaping_daily_plans TO service_role;

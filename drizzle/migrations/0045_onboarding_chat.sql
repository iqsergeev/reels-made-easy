-- Онбординг-чат в кабинете: вопросы по одному, разбор ссылок, направление,
-- готовые заголовки, хуки и сценарии.
--
-- onboarding_chats - одна строка на пользователя:
--   state          - ход чата (шаг, ответы, ссылки и их разбор, направление, результаты),
--                    формат и проверка - src/lib/onboarding-chat.ts (parseOnboardingState);
--   completed_at   - когда чат пройден (повторный запуск из «Профиля» его сбрасывает);
--   ai_calls*      - сколько разборов ссылок и генераций сделано за день (лимит в коде);
--   headlines_used - сколько сохранённых заголовков автопилот уже взял в сборки.
-- Читать свою строку может сам человек, пишет только сервер (service_role):
-- счётчики и результаты не подделать из браузера.
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.onboarding_chats (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz,
  ai_calls integer NOT NULL DEFAULT 0 CHECK (ai_calls >= 0),
  ai_calls_day date,
  headlines_used integer NOT NULL DEFAULT 0 CHECK (headlines_used >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT onboarding_chats_state_size CHECK (pg_column_size(state) <= 200000)
);

ALTER TABLE public.onboarding_chats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.onboarding_chats FROM anon, authenticated;
GRANT SELECT ON public.onboarding_chats TO authenticated;
GRANT ALL ON public.onboarding_chats TO service_role;

DROP POLICY IF EXISTS "onboarding_chats_select_own" ON public.onboarding_chats;
CREATE POLICY "onboarding_chats_select_own" ON public.onboarding_chats
  FOR SELECT TO authenticated USING (user_id = auth.uid());

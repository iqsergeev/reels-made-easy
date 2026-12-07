-- «Распаковка» с OKI (1.235): интервью по одному вопросу, профиль автора и сценарии из него.
--
-- public.author_profiles - одна строка на человека: этап (quick - быстрая, deep - глубокая),
--   статус (interview - идут вопросы, review - профиль собран и ждёт проверки, confirmed - подтверждён),
--   покрытие тем (topics), текущий вопрос (current), профиль (profile, у каждого пункта - номера ответов-источников),
--   сценарии (scenarios). Прогресс сохраняется после каждого ответа - распаковку можно продолжить.
-- public.author_answers - ответы человека как есть (источник правды для профиля: в профиль попадает
--   только то, на что есть ответ).
--
-- Пишет только сервер (service_role) после проверки владельца, владелец читает своё (RLS).
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.author_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  stage text NOT NULL DEFAULT 'quick' CHECK (stage IN ('quick', 'deep')),
  status text NOT NULL DEFAULT 'interview' CHECK (status IN ('interview', 'review', 'confirmed')),
  topics jsonb NOT NULL DEFAULT '{}'::jsonb,
  current jsonb,
  batch jsonb NOT NULL DEFAULT '[]'::jsonb,
  profile jsonb,
  confirmed_at timestamptz,
  scenarios jsonb,
  scenarios_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.author_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  topic text NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 40),
  question text NOT NULL CHECK (char_length(question) <= 600),
  answer text NOT NULL CHECK (char_length(answer) <= 2000),
  followup boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS author_answers_user_idx ON public.author_answers (user_id, created_at);

ALTER TABLE public.author_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.author_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS author_profiles_owner_read ON public.author_profiles;
CREATE POLICY author_profiles_owner_read ON public.author_profiles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS author_answers_owner_read ON public.author_answers;
CREATE POLICY author_answers_owner_read ON public.author_answers
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.author_profiles FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.author_answers FROM anon, authenticated;
REVOKE ALL ON public.author_profiles FROM anon;
REVOKE ALL ON public.author_answers FROM anon;
GRANT SELECT ON public.author_profiles TO authenticated;
GRANT SELECT ON public.author_answers TO authenticated;
GRANT ALL ON public.author_profiles TO service_role;
GRANT ALL ON public.author_answers TO service_role;

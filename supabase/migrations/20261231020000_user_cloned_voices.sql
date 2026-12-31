-- Свои клонированные голоса пользователя (1.724): таблица user_cloned_voices с RLS по владельцу.
-- voice_id - устойчивый идентификатор голоса, который пользователь передаёт в озвучку.
-- provider_ref - внутренний путь к подготовленному аудиореференсу, наружу не отдаётся.
CREATE TABLE IF NOT EXISTS public.user_cloned_voices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  voice_id text NOT NULL UNIQUE CHECK (voice_id ~ '^xv_[a-z0-9]{16,40}$'),
  provider_ref text NOT NULL,
  preview_url text,
  preview_path text,
  consent_confirmed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_cloned_voices_user_created_idx
  ON public.user_cloned_voices (user_id, created_at DESC);

ALTER TABLE public.user_cloned_voices ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_cloned_voices FROM anon;
REVOKE ALL ON public.user_cloned_voices FROM authenticated;
GRANT SELECT (id, user_id, name, voice_id, preview_url, created_at) ON public.user_cloned_voices TO authenticated;
GRANT ALL ON public.user_cloned_voices TO service_role;

DROP POLICY IF EXISTS user_cloned_voices_own_select ON public.user_cloned_voices;
CREATE POLICY user_cloned_voices_own_select ON public.user_cloned_voices
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Долгосрочная память OKI о человеке (факты и предпочтения из переписки).
-- Пишет только сервер (service_role) после ответа OKI платному пользователю.
-- Человек видит и удаляет только свои строки (RLS), добавлять и менять сам не может.
-- Дубли: один и тот же факт (нормализованный текст) хранится один раз на человека.
-- Лимит 40 фактов держит сервер (src/lib/oki-memory.ts). Идемпотентна.

CREATE TABLE IF NOT EXISTS public.oki_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('niche', 'style', 'goal', 'like', 'dislike', 'fact')),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 200),
  norm text NOT NULL CHECK (char_length(norm) BETWEEN 1 AND 200),
  source text NOT NULL DEFAULT 'chat' CHECK (source IN ('chat', 'voice')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oki_memory_user_norm UNIQUE (user_id, norm)
);

CREATE INDEX IF NOT EXISTS oki_memory_user_updated_idx ON public.oki_memory (user_id, updated_at DESC);

ALTER TABLE public.oki_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oki_memory FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.oki_memory TO authenticated;
GRANT ALL ON public.oki_memory TO service_role;

DO $$ BEGIN
  CREATE POLICY oki_memory_owner_read ON public.oki_memory
    FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY oki_memory_owner_delete ON public.oki_memory
    FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

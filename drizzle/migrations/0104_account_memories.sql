-- Память OKI по аккаунтам (переключатель аккаунта в шапке OKI).
-- 1. author_profiles.account_memories: JSONB-карта памяти по id подключённого аккаунта.
--    Общая база экспертности остаётся в memory_facts / memory_voice / memory_stories / memory_portrait
--    и никогда не стирается.
-- 2. oki_memory.account_id: привязка извлечённых из переписки фактов к конкретному аккаунту
--    (NULL = общая база экспертности).
-- Идемпотентна и обратно совместима. На продакшене применять только после одобрения владельца.

ALTER TABLE public.author_profiles
  ADD COLUMN IF NOT EXISTS account_memories jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.oki_memory
  ADD COLUMN IF NOT EXISTS account_id text;

DO $$ BEGIN
  ALTER TABLE public.oki_memory DROP CONSTRAINT IF EXISTS oki_memory_user_norm;
EXCEPTION WHEN undefined_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS oki_memory_user_account_norm_idx
  ON public.oki_memory (user_id, COALESCE(account_id, ''), norm);

CREATE INDEX IF NOT EXISTS oki_memory_user_account_updated_idx
  ON public.oki_memory (user_id, account_id, updated_at DESC);

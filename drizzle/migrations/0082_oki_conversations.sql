-- Несколько чатов OKI (как история диалогов в боковом меню).
--
-- oki_conversations - один диалог OKI: свои ходы в turns (тот же формат, что onboarding_chats.help_turns,
-- см. src/lib/chat-help-turns.ts), название - начало первого сообщения.
-- Активный диалог: is_active = true (один на пользователя). Его ходы дублируются в
-- onboarding_chats.help_turns, поэтому старый путь сохранения ответов не меняется.
-- Прежняя переписка при первом обращении переносится в основной диалог (is_default = true).
-- Пользователь читает только свои строки (RLS); пишет только сервер (service_role).
--
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.oki_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  turns jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oki_conversations_turns_size CHECK (pg_column_size(turns) <= 400000)
);

CREATE INDEX IF NOT EXISTS oki_conversations_user_updated_idx
  ON public.oki_conversations (user_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS oki_conversations_user_default_idx
  ON public.oki_conversations (user_id) WHERE is_default;

CREATE UNIQUE INDEX IF NOT EXISTS oki_conversations_user_active_idx
  ON public.oki_conversations (user_id) WHERE is_active;

ALTER TABLE public.oki_conversations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.oki_conversations FROM PUBLIC, anon;
GRANT SELECT ON public.oki_conversations TO authenticated;

DO $$ BEGIN
  CREATE POLICY "Users read own oki conversations"
  ON public.oki_conversations FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

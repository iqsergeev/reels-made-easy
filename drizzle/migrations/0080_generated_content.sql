-- «Мой контент» (1.367): записи о генерациях картинок, каруселей и видео.
-- Генерация пока заглушка: сервер создаёт строку со статусом queued, сеть не трогает.
-- Пользователь читает только свои строки (RLS); пишет только сервер (service_role).
-- Идемпотентна.

CREATE TABLE IF NOT EXISTS public.generated_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image', 'carousel', 'video', 'avatar')),
  model text NOT NULL,
  prompt text NOT NULL DEFAULT '',
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'ready', 'failed')),
  file_path text,
  aspect text,
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS generated_content_user_created_idx
  ON public.generated_content (user_id, created_at DESC);

ALTER TABLE public.generated_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.generated_content FROM PUBLIC, anon;
GRANT SELECT ON public.generated_content TO authenticated;

DO $$ BEGIN
  CREATE POLICY "Users read own generated content"
  ON public.generated_content FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Сюжетные ролики OKI: проект, сцены, исходники с лицензиями и очередь сборки.
-- Пишет и читает только сервер (service_role). Идемпотентна.

CREATE TABLE IF NOT EXISTS public.story_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'voicing', 'queued', 'processing', 'ready', 'failed')),
  project jsonb NOT NULL DEFAULT '{}'::jsonb,
  voice jsonb,
  output_path text,
  duration_sec numeric,
  qc jsonb,
  error text,
  credits_charged integer NOT NULL DEFAULT 0,
  credits_refunded boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  generated_content_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz
);

CREATE INDEX IF NOT EXISTS story_videos_user_idx ON public.story_videos (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS story_videos_status_idx ON public.story_videos (status, updated_at);

ALTER TABLE public.story_videos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.story_videos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.story_videos TO service_role;

NOTIFY pgrst, 'reload schema';

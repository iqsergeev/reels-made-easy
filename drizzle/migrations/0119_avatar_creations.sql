-- «Создать свой аватар»: сборка фото-паспорта и видеокарточки.
-- id задаёт клиент при подтверждении, повторный запрос не списывает кредиты второй раз.
-- Пишет и читает только сервер (service_role). Идемпотентна.

CREATE TABLE IF NOT EXISTS public.avatar_creations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  avatar_id uuid REFERENCES public.user_avatars(id) ON DELETE SET NULL,
  name text NOT NULL,
  traits text NOT NULL DEFAULT '',
  lang text NOT NULL DEFAULT 'ru',
  photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  voice_path text NOT NULL,
  status text NOT NULL DEFAULT 'starting'
    CHECK (status IN ('starting', 'photo', 'video_starting', 'video', 'done', 'failed')),
  photo_content_id uuid,
  video_content_id uuid,
  cost integer NOT NULL DEFAULT 0,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS avatar_creations_user_idx ON public.avatar_creations (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS avatar_creations_one_active_idx
  ON public.avatar_creations (user_id)
  WHERE status IN ('starting', 'photo', 'video_starting', 'video');

ALTER TABLE public.avatar_creations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.avatar_creations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.avatar_creations TO service_role;

NOTIFY pgrst, 'reload schema';

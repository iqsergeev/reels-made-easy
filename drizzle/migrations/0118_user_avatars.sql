-- «Мои аватары»: паспорта персонажей в «Моём контенте».
-- Пишет и читает только сервер (service_role). Идемпотентна.

CREATE TABLE IF NOT EXISTS public.user_avatars (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  traits text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_avatars_user_idx ON public.user_avatars (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.user_avatar_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  avatar_id uuid NOT NULL REFERENCES public.user_avatars(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
  path text NOT NULL,
  name text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (avatar_id, path)
);

CREATE INDEX IF NOT EXISTS user_avatar_files_user_idx ON public.user_avatar_files (user_id);

ALTER TABLE public.user_avatars ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_avatar_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_avatars FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.user_avatar_files FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_avatars TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_avatar_files TO service_role;

NOTIFY pgrst, 'reload schema';

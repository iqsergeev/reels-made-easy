-- Раскадровка в чате OKI (1.632): таблицы storyboards и storyboard_frames с RLS.
CREATE TABLE IF NOT EXISTS public.storyboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  chat_id text,
  message_id text,
  title text NOT NULL DEFAULT '',
  script text NOT NULL,
  frames_count integer NOT NULL CHECK (frames_count >= 4 AND frames_count <= 50),
  aspect text NOT NULL DEFAULT '9:16',
  style text NOT NULL DEFAULT 'cinematic',
  character_desc text NOT NULL DEFAULT '',
  character_ref text,
  status text NOT NULL DEFAULT 'draft',
  video_model text NOT NULL DEFAULT 'happywan',
  video_duration integer NOT NULL DEFAULT 12,
  video_quality text NOT NULL DEFAULT '720p',
  video_content_id uuid REFERENCES public.generated_content(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS storyboards_user_chat_msg_idx
  ON public.storyboards (user_id, chat_id, message_id, created_at DESC);

CREATE INDEX IF NOT EXISTS storyboards_user_created_idx
  ON public.storyboards (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.storyboard_frames (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storyboard_id uuid NOT NULL REFERENCES public.storyboards(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  idx integer NOT NULL CHECK (idx >= 1 AND idx <= 50),
  scene_text text NOT NULL DEFAULT '',
  prompt text NOT NULL DEFAULT '',
  content_id uuid REFERENCES public.generated_content(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  selected boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (storyboard_id, idx)
);

CREATE INDEX IF NOT EXISTS storyboard_frames_storyboard_idx
  ON public.storyboard_frames (storyboard_id, idx ASC);

ALTER TABLE public.storyboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storyboard_frames ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storyboards_own_select ON public.storyboards;
CREATE POLICY storyboards_own_select ON public.storyboards
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboards_own_insert ON public.storyboards;
CREATE POLICY storyboards_own_insert ON public.storyboards
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboards_own_update ON public.storyboards;
CREATE POLICY storyboards_own_update ON public.storyboards
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboards_own_delete ON public.storyboards;
CREATE POLICY storyboards_own_delete ON public.storyboards
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboard_frames_own_select ON public.storyboard_frames;
CREATE POLICY storyboard_frames_own_select ON public.storyboard_frames
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboard_frames_own_insert ON public.storyboard_frames;
CREATE POLICY storyboard_frames_own_insert ON public.storyboard_frames
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboard_frames_own_update ON public.storyboard_frames;
CREATE POLICY storyboard_frames_own_update ON public.storyboard_frames
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS storyboard_frames_own_delete ON public.storyboard_frames;
CREATE POLICY storyboard_frames_own_delete ON public.storyboard_frames
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

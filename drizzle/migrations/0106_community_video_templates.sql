-- Библиотека пользовательских видео-шаблонов и ремиксов (пункты 1-3).
-- Идемпотентна: безопасна для повторного применения.

CREATE TABLE IF NOT EXISTS public.community_video_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source_generation_id uuid NOT NULL REFERENCES public.generated_content(id) ON DELETE CASCADE,
  title text NOT NULL,
  prompt text NOT NULL DEFAULT '',
  video_path text NOT NULL,
  poster_path text,
  model text NOT NULL,
  aspect_ratio text NOT NULL DEFAULT '9:16',
  duration_sec integer,
  category text NOT NULL DEFAULT 'community',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  remix_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT community_video_templates_source_gen_unique UNIQUE (source_generation_id)
);

CREATE INDEX IF NOT EXISTS community_video_templates_status_created_idx
  ON public.community_video_templates (status, created_at DESC);

CREATE INDEX IF NOT EXISTS community_video_templates_author_idx
  ON public.community_video_templates (author_user_id, created_at DESC);

ALTER TABLE public.community_video_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_video_templates FROM PUBLIC, anon;
GRANT SELECT ON public.community_video_templates TO authenticated;

DO $$ BEGIN
  CREATE POLICY "Users read approved or own community templates"
  ON public.community_video_templates FOR SELECT TO authenticated
  USING (status = 'approved' OR author_user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Связь «оригинал - ремикс» на таблице генераций.
ALTER TABLE public.generated_content
  ADD COLUMN IF NOT EXISTS source_template_id uuid REFERENCES public.community_video_templates(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS generated_content_source_template_idx
  ON public.generated_content (source_template_id)
  WHERE source_template_id IS NOT NULL;

-- Журнал ремиксов для учёта авторов и будущих вознаграждений.
CREATE TABLE IF NOT EXISTS public.template_remixes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.community_video_templates(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  remix_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  generation_id uuid NOT NULL REFERENCES public.generated_content(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT template_remixes_generation_unique UNIQUE (generation_id)
);

CREATE INDEX IF NOT EXISTS template_remixes_template_idx
  ON public.template_remixes (template_id, created_at DESC);

CREATE INDEX IF NOT EXISTS template_remixes_author_idx
  ON public.template_remixes (author_user_id, created_at DESC);

ALTER TABLE public.template_remixes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.template_remixes FROM PUBLIC, anon;
GRANT SELECT ON public.template_remixes TO authenticated;

DO $$ BEGIN
  CREATE POLICY "Users read own template remixes"
  ON public.template_remixes FOR SELECT TO authenticated
  USING (author_user_id = (SELECT auth.uid()) OR remix_user_id = (SELECT auth.uid()));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

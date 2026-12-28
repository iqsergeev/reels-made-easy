-- 0117: Витрина видео-шаблонов по нишам и 3 формата сборки (avatar_voice, object_scenes, hybrid)

ALTER TABLE public.video_templates
  ADD COLUMN IF NOT EXISTS niche text NOT NULL DEFAULT 'content',
  ADD COLUMN IF NOT EXISTS assembly_format text NOT NULL DEFAULT 'avatar_voice',
  ADD COLUMN IF NOT EXISTS required_inputs jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS preview_video_url text,
  ADD COLUMN IF NOT EXISTS poster_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'video_templates_niche_check'
  ) THEN
    ALTER TABLE public.video_templates
      ADD CONSTRAINT video_templates_niche_check
      CHECK (niche IN ('real_estate', 'business_marketing', 'beauty', 'content'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'video_templates_assembly_format_check'
  ) THEN
    ALTER TABLE public.video_templates
      ADD CONSTRAINT video_templates_assembly_format_check
      CHECK (assembly_format IN ('avatar_voice', 'object_scenes', 'hybrid'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS video_templates_scope_pub_niche_idx
  ON public.video_templates (scope, is_published, niche, created_at DESC);

ALTER TABLE public.video_template_renders
  ADD COLUMN IF NOT EXISTS assembly_format text NOT NULL DEFAULT 'avatar_voice',
  ADD COLUMN IF NOT EXISTS avatar_id text,
  ADD COLUMN IF NOT EXISTS voice_id text,
  ADD COLUMN IF NOT EXISTS interior_transform boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS floorplan_photo_path text;

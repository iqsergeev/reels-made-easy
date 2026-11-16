-- Охватные ролики: шаблоны (хвост + аудио + точка среза + текстовые слои),
-- чтобы не разбирать исходник при каждой сборке. В хук подставляется подложка клиента.
--
-- 1. reach_templates / reach_template_text_layers — каталог шаблонов.
--    source_key уникален (короткий код своей библиотеки или хеш загрузки клиента).
--    origin: library (наши ролики) или user_upload (загрузка клиента, его ответственность).
--    Пишет только service_role / воркер; пользователь читает готовые библиотечные
--    и свои загруженные.
-- 2. Приватный бакет reach-templates: исходник, хвост, аудио, превью.
-- 3. reel_batch_assets.backing_kind — talking_head / other, чтобы для хука-человека
--    брать «говорящую» подложку клиента.
-- 4. reel_batches.kind = reach + template_id — партия охватного ролика.
-- Миграция идемпотентна. На живую базу не применяется этим PR — только файл в репозитории.

-- 1. Шаблоны.
CREATE TABLE IF NOT EXISTS public.reach_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE
    CHECK (char_length(source_key) BETWEEN 1 AND 200),
  source_url text
    CHECK (source_url IS NULL OR char_length(source_url) <= 2000),
  origin text NOT NULL
    CHECK (origin IN ('library', 'user_upload')),
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'analyzing', 'ready', 'needs_review', 'failed', 'rejected')),
  cut_point_sec numeric
    CHECK (cut_point_sec IS NULL OR cut_point_sec >= 0),
  cut_frame integer
    CHECK (cut_frame IS NULL OR cut_frame >= 0),
  duration_sec numeric
    CHECK (duration_sec IS NULL OR duration_sec > 0),
  fps numeric
    CHECK (fps IS NULL OR fps > 0),
  width integer
    CHECK (width IS NULL OR width > 0),
  height integer
    CHECK (height IS NULL OR height > 0),
  hook_type text
    CHECK (hook_type IS NULL OR hook_type IN ('person', 'other', 'unknown')),
  hook_duration_sec numeric
    CHECK (hook_duration_sec IS NULL OR hook_duration_sec >= 0),
  source_path text
    CHECK (source_path IS NULL OR char_length(source_path) BETWEEN 1 AND 700),
  tail_path text
    CHECK (tail_path IS NULL OR char_length(tail_path) BETWEEN 1 AND 700),
  audio_path text
    CHECK (audio_path IS NULL OR char_length(audio_path) BETWEEN 1 AND 700),
  preview_path text
    CHECK (preview_path IS NULL OR char_length(preview_path) BETWEEN 1 AND 700),
  -- Ручные слои текста, если нет vision-ключа: воркер берёт их при разборе.
  manual_layers jsonb
    CHECK (manual_layers IS NULL OR jsonb_typeof(manual_layers) = 'array'),
  error text
    CHECK (error IS NULL OR char_length(error) <= 2000),
  analyzed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reach_templates_origin_owner CHECK (
    (origin = 'library' AND owner_user_id IS NULL)
    OR (origin = 'user_upload' AND owner_user_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS reach_templates_status_created
  ON public.reach_templates (status, created_at, id);

CREATE TABLE IF NOT EXISTS public.reach_template_text_layers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.reach_templates(id) ON DELETE CASCADE,
  content text NOT NULL
    CHECK (char_length(content) BETWEEN 1 AND 2000),
  -- Нормализованные координаты (0–1) в кадре 1080×1920: x/y — левый верх слоя.
  x numeric NOT NULL CHECK (x >= 0 AND x <= 1),
  y numeric NOT NULL CHECK (y >= 0 AND y <= 1),
  width numeric CHECK (width IS NULL OR (width > 0 AND width <= 1)),
  height numeric CHECK (height IS NULL OR (height > 0 AND height <= 1)),
  align text NOT NULL DEFAULT 'center'
    CHECK (align IN ('left', 'center', 'right')),
  font_size integer CHECK (font_size IS NULL OR font_size BETWEEN 8 AND 400),
  font_weight text CHECK (font_weight IS NULL OR font_weight IN ('regular', 'bold')),
  font_color text CHECK (font_color IS NULL OR char_length(font_color) BETWEEN 1 AND 32),
  stroke_color text CHECK (stroke_color IS NULL OR char_length(stroke_color) BETWEEN 1 AND 32),
  stroke_width numeric CHECK (stroke_width IS NULL OR stroke_width BETWEEN 0 AND 40),
  box_color text CHECK (box_color IS NULL OR char_length(box_color) BETWEEN 1 AND 32),
  box_alpha numeric CHECK (box_alpha IS NULL OR (box_alpha >= 0 AND box_alpha <= 1)),
  start_sec numeric NOT NULL DEFAULT 0 CHECK (start_sec >= 0),
  end_sec numeric CHECK (end_sec IS NULL OR end_sec >= 0),
  z_index integer NOT NULL DEFAULT 0,
  region text NOT NULL DEFAULT 'hook'
    CHECK (region IN ('hook', 'tail')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reach_template_text_layers_template
  ON public.reach_template_text_layers (template_id, z_index, created_at);

ALTER TABLE public.reach_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reach_template_text_layers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read library ready or own reach templates" ON public.reach_templates;
CREATE POLICY "Read library ready or own reach templates"
  ON public.reach_templates FOR SELECT TO authenticated
  USING (
    (origin = 'library' AND status = 'ready')
    OR owner_user_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS "Read layers of visible reach templates" ON public.reach_template_text_layers;
CREATE POLICY "Read layers of visible reach templates"
  ON public.reach_template_text_layers FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.reach_templates t
      WHERE t.id = reach_template_text_layers.template_id
        AND (
          (t.origin = 'library' AND t.status = 'ready')
          OR t.owner_user_id = (SELECT auth.uid())
        )
    )
  );

GRANT SELECT ON public.reach_templates TO authenticated;
GRANT SELECT ON public.reach_template_text_layers TO authenticated;
GRANT ALL ON public.reach_templates TO service_role;
GRANT ALL ON public.reach_template_text_layers TO service_role;

-- Запись шаблонов — только service_role (воркер через API сайта). Прямых INSERT
-- для authenticated нет.

CREATE OR REPLACE FUNCTION public.claim_reach_analysis()
RETURNS SETOF public.reach_templates
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE picked uuid;
BEGIN
  SELECT t.id INTO picked FROM public.reach_templates t
  WHERE t.status = 'pending' AND t.source_path IS NOT NULL
  ORDER BY t.created_at, t.id FOR UPDATE OF t SKIP LOCKED LIMIT 1;
  IF picked IS NULL THEN RETURN; END IF;
  RETURN QUERY UPDATE public.reach_templates t
    SET status = 'analyzing'
    WHERE t.id = picked AND t.status = 'pending'
    RETURNING t.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_reach_analysis() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reach_analysis() TO service_role;

-- 2. Приватный бакет для файлов шаблона. Пользователь в бакет не пишет:
--    загрузка и разбор идут через воркер / service_role.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'reach-templates',
  'reach-templates',
  false,
  524288000,
  ARRAY['video/mp4', 'video/quicktime', 'audio/mp4', 'audio/aac', 'image/png', 'image/jpeg']
)
ON CONFLICT (id) DO NOTHING;

-- 3. Тип подложки клиента: talking_head — человек в кадре.
ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS backing_kind text;
ALTER TABLE public.reel_batch_assets DROP CONSTRAINT IF EXISTS reel_batch_assets_backing_kind_check;
ALTER TABLE public.reel_batch_assets ADD CONSTRAINT reel_batch_assets_backing_kind_check
  CHECK (backing_kind IS NULL OR backing_kind IN ('talking_head', 'other'));

-- 4. Партия охватного ролика ссылается на готовый шаблон.
ALTER TABLE public.reel_batches ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'standard';
ALTER TABLE public.reel_batches DROP CONSTRAINT IF EXISTS reel_batches_kind_check;
ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_kind_check
  CHECK (kind IN ('standard', 'reach'));

ALTER TABLE public.reel_batches ADD COLUMN IF NOT EXISTS template_id uuid;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reel_batches_template_id_fkey'
  ) THEN
    ALTER TABLE public.reel_batches
      ADD CONSTRAINT reel_batches_template_id_fkey
      FOREIGN KEY (template_id) REFERENCES public.reach_templates(id);
  END IF;
END $$;

ALTER TABLE public.reel_batches DROP CONSTRAINT IF EXISTS reel_batches_kind_template_check;
ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_kind_template_check
  CHECK (
    (kind = 'standard' AND template_id IS NULL)
    OR (kind = 'reach' AND template_id IS NOT NULL)
  );

-- Онбординг без кодового слова: человек кидает скриншот профиля или пишет пару слов
-- о себе (+ сайт), а кодовое слово выбирает при создании партии — одно на все
-- ролики или своё у каждого.
--
-- 1. profiles: бриф из онбординга (для генерации хуков следующих партий) и режим
--    кодового слова. Слово «на все» по-прежнему в profiles.code_word (0008/0011).
-- 2. reel_batch_assets.code_word: слово конкретного ролика. Воркер дописывает его
--    в хук, если хук не утверждён заранее (платные партии без предпросмотра).
-- 3. Подключение Instagram через Zernio (OAuth): профиль Zernio пользователя,
--    id аккаунта и @username. Пишет только сервер (service_role) — пользователь
--    профиль напрямую не меняет (0001), так что чужой аккаунт не подставить.
-- 4. Подложки: фото (JPG, PNG, WebP) наравне с видео, от 1 до 3 в партии.
--    reel_batch_assets.kind — вычисляемое «image»/«video» по content_type.
-- Миграция идемпотентна: её можно применить повторно.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS code_word_mode text NOT NULL DEFAULT 'single'
  CHECK (code_word_mode IN ('single', 'per_reel'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS about text
  CHECK (about IS NULL OR char_length(about) <= 600);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS site_url text
  CHECK (site_url IS NULL OR (char_length(site_url) <= 300 AND site_url ~ '^https?://'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS brief_product text
  CHECK (brief_product IS NULL OR char_length(brief_product) <= 200);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS brief_audience text
  CHECK (brief_audience IS NULL OR char_length(brief_audience) <= 200);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS brief_tone text
  CHECK (brief_tone IS NULL OR brief_tone IN ('ty', 'vy'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS brief_notes text[]
  CHECK (brief_notes IS NULL OR cardinality(brief_notes) <= 5);

ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS code_word text
  CHECK (code_word IS NULL OR (char_length(code_word) BETWEEN 1 AND 20 AND code_word ~ '^[[:alnum:]]+$'));

-- Профиль пользователь напрямую не меняет (0001), поэтому — функции, как set_profile_niche.
CREATE OR REPLACE FUNCTION public.set_profile_brief(
  p_about text, p_site_url text, p_product text, p_audience text, p_tone text, p_notes text[]
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_tone IS NOT NULL AND p_tone NOT IN ('ty', 'vy') THEN RAISE EXCEPTION 'Invalid tone'; END IF;
  IF char_length(coalesce(p_about, '')) > 600
    OR char_length(coalesce(p_site_url, '')) > 300
    OR char_length(coalesce(p_product, '')) > 200
    OR char_length(coalesce(p_audience, '')) > 200
    OR cardinality(coalesce(p_notes, '{}'::text[])) > 5 THEN
    RAISE EXCEPTION 'Brief too long';
  END IF;
  IF nullif(p_site_url, '') IS NOT NULL AND p_site_url !~ '^https?://' THEN RAISE EXCEPTION 'Invalid site'; END IF;
  UPDATE public.profiles SET
    about = nullif(btrim(p_about), ''),
    site_url = nullif(btrim(p_site_url), ''),
    brief_product = nullif(btrim(p_product), ''),
    brief_audience = nullif(btrim(p_audience), ''),
    brief_tone = p_tone,
    brief_notes = (SELECT array_agg(left(n, 300)) FROM unnest(coalesce(p_notes, '{}'::text[])) AS n WHERE btrim(n) <> '')
  WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_brief(text, text, text, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_brief(text, text, text, text, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_profile_code_word_mode(p_mode text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('single', 'per_reel') THEN RAISE EXCEPTION 'Invalid code word mode'; END IF;
  UPDATE public.profiles SET code_word_mode = p_mode WHERE user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.set_profile_code_word_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_profile_code_word_mode(text) TO authenticated;

-- 3. Instagram через Zernio.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS zernio_profile_id text
  CHECK (zernio_profile_id IS NULL OR char_length(zernio_profile_id) <= 64);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS zernio_account_id text
  CHECK (zernio_account_id IS NULL OR char_length(zernio_account_id) <= 64);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS instagram_username text
  CHECK (instagram_username IS NULL OR char_length(instagram_username) <= 60);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS instagram_connected_at timestamptz;

-- 4. Фото и видео, от 1 до 3 подложек в партии.
ALTER TABLE public.reel_batch_assets ADD COLUMN IF NOT EXISTS kind text
  GENERATED ALWAYS AS (CASE WHEN content_type ~ '^image/' THEN 'image' ELSE 'video' END) STORED;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reel_batch_assets_content_type_check_media') THEN
    ALTER TABLE public.reel_batch_assets ADD CONSTRAINT reel_batch_assets_content_type_check_media
      CHECK (content_type ~ '^video/' OR content_type IN ('image/jpeg', 'image/png', 'image/webp')) NOT VALID;
  END IF;
  -- NOT VALID: старые платные партии могли быть больше трёх, новые — не больше трёх.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reel_batches_source_count_max3') THEN
    ALTER TABLE public.reel_batches ADD CONSTRAINT reel_batches_source_count_max3
      CHECK (source_count BETWEEN 1 AND 3) NOT VALID;
  END IF;
END $$;

-- Не больше трёх подложек на партию и в самой таблице (AFTER: видит все строки вставки).
CREATE OR REPLACE FUNCTION public.enforce_batch_asset_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.reel_batch_assets WHERE batch_id = NEW.batch_id) > 3 THEN
    RAISE EXCEPTION 'At most 3 sources per batch';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_batch_asset_limit() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS reel_batch_assets_limit ON public.reel_batch_assets;
CREATE TRIGGER reel_batch_assets_limit AFTER INSERT ON public.reel_batch_assets
  FOR EACH ROW EXECUTE FUNCTION public.enforce_batch_asset_limit();

-- Бакет исходников создавался без списка MIME (0002). Если список всё же задан — добавим фото.
UPDATE storage.buckets
SET allowed_mime_types = (
  SELECT array_agg(DISTINCT t) FROM unnest(allowed_mime_types || ARRAY['image/jpeg', 'image/png', 'image/webp']) AS t
)
WHERE id = 'reel-source-videos' AND allowed_mime_types IS NOT NULL;

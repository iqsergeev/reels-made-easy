-- Facebook как отдельная соцсеть в «Соцсетях»: страница Facebook, подключённая через Zernio
-- (GET /v1/connect/facebook, выбор страницы показывает Zernio). Публикация роликов как Reels
-- страницы, статус по сети - в reel_output_publications (platform = facebook).
--
-- Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS zernio_facebook_account_id text
  CHECK (zernio_facebook_account_id IS NULL OR char_length(zernio_facebook_account_id) <= 64);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS facebook_page_name text
  CHECK (facebook_page_name IS NULL OR char_length(facebook_page_name) <= 120);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS facebook_connected_at timestamptz;

ALTER TABLE public.reel_output_publications DROP CONSTRAINT IF EXISTS reel_output_publications_platform_check;
ALTER TABLE public.reel_output_publications ADD CONSTRAINT reel_output_publications_platform_check
  CHECK (platform IN ('instagram', 'tiktok', 'facebook'));

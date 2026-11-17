-- TikTok в «Профиле»: только отображение подключённого аккаунта.
-- Автопубликация в TikTok не включается. Идемпотентна.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS zernio_tiktok_account_id text
  CHECK (zernio_tiktok_account_id IS NULL OR char_length(zernio_tiktok_account_id) <= 64);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS tiktok_username text
  CHECK (tiktok_username IS NULL OR char_length(tiktok_username) <= 60);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS tiktok_connected_at timestamptz;

-- Автопилот крутит подложки по кругу: одна и та же подложка может войти
-- в несколько роликов. Снимаем уникальность reel_batch_assets.object_path
-- (она не давала повторно взять файл). Курсор в профиле - последняя взятая
-- подложка. Битые исходники помечаем, чтобы пропускать их в круге.
--
-- Идемпотентна.

ALTER TABLE public.reel_batch_assets DROP CONSTRAINT IF EXISTS reel_batch_assets_object_path_key;
CREATE INDEX IF NOT EXISTS reel_batch_assets_object_path_idx ON public.reel_batch_assets (object_path);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gallery_autopilot_cursor text;

ALTER TABLE public.user_backings
  ADD COLUMN IF NOT EXISTS autopilot_broken boolean NOT NULL DEFAULT false;

GRANT UPDATE (
  last_used_at,
  autopilot_status,
  autopilot_batch_id,
  autopilot_error,
  autopilot_lang,
  autopilot_started_at,
  autopilot_broken
) ON public.user_backings TO authenticated;

-- «Публиковать сам» (1.470): метка поста, который поставил в отложенную публикацию сам автопилот.
-- Выключение «Публиковать сам» или автопилота снимает только такие посты; ручные («Опубликовать») не трогает.
-- Тумблер «Публиковать сам» - старая колонка profiles.autopilot_auto_publish (0068, по умолчанию false).
-- Миграция никому публикацию не включает и строки не меняет. Идемпотентна.
ALTER TABLE public.reel_batch_outputs
  ADD COLUMN IF NOT EXISTS autopilot_scheduled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.reel_batch_outputs.autopilot_scheduled IS 'Отложенный пост этого ролика поставил автопилот («Публиковать сам»).';
COMMENT ON COLUMN public.profiles.autopilot_auto_publish IS 'Тумблер «Публиковать сам»: автопилот сам ставит ролики из медиаплана в отложенную публикацию.';

-- Два флага автопилота: принимать подложки и выкладывать в календарь и соцсеть без подтверждения.
-- Старые настройки (gallery_autopilot, режим Reels, музыка) не удаляем.
-- У кого уже включён автопилот публикации, новый флаг выкладки включаем, чтобы поведение не изменилось.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS autopilot_accept_backings boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS autopilot_auto_publish boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.profiles.autopilot_accept_backings IS 'Автоматически принимать подложки без подтверждения.';
COMMENT ON COLUMN public.profiles.autopilot_auto_publish IS 'Автоматически выкладывать в календарь и соцсеть без подтверждения.';

UPDATE public.profiles
  SET autopilot_auto_publish = true
  WHERE gallery_autopilot = true
    AND autopilot_auto_publish = false;

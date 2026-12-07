-- Личные настройки кабинета (в том числе выбранный голос OKI).
-- На проде применяется только при выкладке: до этого клиент хранит выбор локально,
-- а сервер спокойно переживает отсутствие колонки.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.profiles.settings IS 'Личные настройки кабинета, в том числе выбранный голос OKI.';

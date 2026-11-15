-- Опция автопубликации (590 ₽): отдельный аддон, не входит в основную подписку
-- 1 590 ₽. Календарь со слотами виден всем бесплатно; в Zernio ролики уходят
-- только пока аддон активен и срок не истёк.
--
-- Поля пишет только сервер (service_role). Пользователь профиль напрямую не
-- меняет (0001), чужой аддон себе не включить. Оферты в lava.top для этой
-- опции пока нет — колонки готовы к вебхуку, до него аддон можно включить
-- только тестовой панелью владельца.
-- Миграция идемпотентна: её можно применить повторно.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopost_status text NOT NULL DEFAULT 'none'
  CHECK (autopost_status IN ('none', 'active', 'cancelled'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS autopost_expires_at timestamptz;

COMMENT ON COLUMN public.profiles.autopost_status IS
  'Аддон автопубликации: none / active / cancelled. Не путать с subscription_status.';
COMMENT ON COLUMN public.profiles.autopost_expires_at IS
  'Срок аддона автопубликации. Публикация в Zernio только при status=active и сроке в будущем.';

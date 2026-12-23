-- Переключатель «Генерировать обложку» в настройках автопилота (по умолчанию выключен).
-- Если выключен, обложка автоматически перед выкладкой не генерируется - используется только та, которую человек уже сгенерировал сам.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS autopilot_generate_cover boolean NOT NULL DEFAULT false;

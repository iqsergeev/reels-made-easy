-- Пропущенные битые видео в готовой сборке.
--
-- Воркер собирает ролики по одному и пропускает видео, которое не удалось прочитать
-- (битый файл), а остальные ролики сборки отдаёт как готовые. В /complete он
-- присылает список пропущенных (skipped). Сервер записывает их число сюда, чтобы
-- кабинет показал клиенту «1 видео не удалось обработать - файл повреждён».
--
-- Пишет только service_role (обработчик /api/public/worker/complete). Клиент
-- читает колонку вместе со своей строкой reel_batches (RLS уже есть).
--
-- Идемпотентна. На живую базу этим PR не применяется: только файл в репозитории.
-- Без неё всё работает как раньше: сервер логирует пропуск, кабинет плашку не показывает.

ALTER TABLE public.reel_batches
  ADD COLUMN IF NOT EXISTS skipped_sources integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reel_batches_skipped_sources_check'
      AND conrelid = 'public.reel_batches'::regclass
  ) THEN
    ALTER TABLE public.reel_batches
      ADD CONSTRAINT reel_batches_skipped_sources_check
      CHECK (skipped_sources >= 0 AND skipped_sources <= 500);
  END IF;
END $$;

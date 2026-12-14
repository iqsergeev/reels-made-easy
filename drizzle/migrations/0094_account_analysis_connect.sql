-- «Разбор аккаунта» 1.458: подключение своим ключом, описание профиля, время просмотра.
--
-- account_analyses: статус connected (аккаунт подключён, разбора ещё не было), bio - описание из шапки,
-- которое человек вставил сам (до 2200 символов). account_reels: среднее время просмотра (мс).
-- Ничего не удаляет. Идемпотентна.

ALTER TABLE public.account_analyses DROP CONSTRAINT IF EXISTS account_analyses_status_check;
ALTER TABLE public.account_analyses
  ADD CONSTRAINT account_analyses_status_check CHECK (status IN ('connected', 'queued', 'running', 'completed', 'failed'));
ALTER TABLE public.account_analyses ADD COLUMN IF NOT EXISTS bio text;
DO $$ BEGIN
  ALTER TABLE public.account_analyses ADD CONSTRAINT account_analyses_bio_len CHECK (bio IS NULL OR char_length(bio) <= 2200);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.account_reels ADD COLUMN IF NOT EXISTS avg_watch_ms bigint;

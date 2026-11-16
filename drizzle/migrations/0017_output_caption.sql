-- Своя подпись к ролику (описание поста в Instagram) на reel_batch_outputs.
-- Сейчас подпись считается при показе и публикации: хук + призыв с кодовым словом
-- (src/lib/hook-text.ts, reelCaption). Кодовое слово уже есть:
--   profiles.code_word и reel_batch_assets.code_word (0013), режим none — 0014.
-- Колонка нужна, чтобы правки описания из календаря дошли до публикации в Zernio.
-- Пользователь на outputs имеет только SELECT; пишет service_role
-- (как scheduled_for) через серверную функцию кабинета.
-- 0016 — шаблоны охватных роликов, уже в репозитории.
-- Идемпотентна. На живую базу этим PR не применяется.

ALTER TABLE public.reel_batch_outputs ADD COLUMN IF NOT EXISTS caption text
  CHECK (caption IS NULL OR char_length(caption) BETWEEN 1 AND 2200);

-- Обложки (thumbnail) постов в Медиаплане: своя картинка или генерация через ИИ.
-- Идемпотентная миграция: добавляет cover_path в reel_batch_outputs и приватный бакет reel-covers.

ALTER TABLE public.reel_batch_outputs
  ADD COLUMN IF NOT EXISTS cover_path text
  CHECK (cover_path IS NULL OR (char_length(cover_path) <= 700 AND cover_path NOT LIKE '%..%'));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('reel-covers', 'reel-covers', false, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

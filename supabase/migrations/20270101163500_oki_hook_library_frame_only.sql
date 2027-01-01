-- Режим библиотеки хуков: по умолчанию только короткая подсказка по видимой детали кадра.
ALTER TABLE public.hook_library_settings
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'frame_only'
  CHECK (mode IN ('frame_only', 'full'));
NOTIFY pgrst, 'reload schema';

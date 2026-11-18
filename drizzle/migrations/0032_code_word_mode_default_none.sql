-- Для новых профилей режим кодового слова по умолчанию - «без кодового слова» (none).
-- Существующие строки не меняем.
-- Идемпотентна.

ALTER TABLE public.profiles ALTER COLUMN code_word_mode SET DEFAULT 'none';
